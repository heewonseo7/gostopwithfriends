import { randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import { setTimeout as pause } from "node:timers/promises";
import { verifyFairMatch } from "../apps/server/src/fairness.ts";
import type { RoomSnapshot, ServerMessage } from "../packages/protocol/src/index.ts";

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "ws://127.0.0.1:3001/ws" },
    mode: { type: "string", default: "matgo" },
    rounds: { type: "string", default: "3" },
    bonuses: { type: "boolean", default: false },
    reconnect: { type: "boolean", default: false },
    timeout: { type: "boolean", default: false },
    forfeit: { type: "boolean", default: false },
  },
});
const mode = values.mode;
const rounds = Number(values.rounds);
if (mode !== "matgo" && mode !== "gostop") throw new Error("Expected --mode matgo or gostop");
if (!Number.isSafeInteger(rounds) || rounds < 1 || rounds > 100)
  throw new Error("Expected --rounds 1–100");
if (values.timeout && values.forfeit) throw new Error("Choose either --timeout or --forfeit");
let request = 0;
const sockets: WebSocket[] = [];

async function connect(resumeToken?: string) {
  const socket = new WebSocket(values.url);
  sockets.push(socket);
  const messages: ServerMessage[] = [];
  socket.addEventListener("message", (event) => {
    if (typeof event.data !== "string") return;
    messages.push(JSON.parse(event.data) as ServerMessage);
  });
  const deadline = Date.now() + 5000;
  while (socket.readyState === WebSocket.CONNECTING && Date.now() < deadline) await pause(5);
  if (socket.readyState !== WebSocket.OPEN)
    throw new Error("Unable to connect; start pnpm dev:server first");

  async function next(timeoutMs = 5000): Promise<ServerMessage> {
    const deadline = Date.now() + timeoutMs;
    while (!messages.length && Date.now() < deadline && socket.readyState === WebSocket.OPEN)
      await pause(2);
    const message = messages.shift();
    if (!message) throw new Error("Socket closed or message timeout");
    return message;
  }
  const sessionRequest = `session-${++request}`;
  socket.send(
    JSON.stringify({
      v: 1,
      requestId: sessionRequest,
      ...(resumeToken ? { type: "resume_session", resumeToken } : { type: "open_session" }),
    }),
  );
  const ready = await next();
  if (
    ready.type !== "session_ready" ||
    ready.requestId !== sessionRequest ||
    ready.resumed !== !!resumeToken
  )
    throw new Error("Session handshake failed");
  return {
    socket,
    token: ready.resumeToken,
    async command(type: string, fields: object = {}) {
      const requestId = `smoke-${++request}`;
      socket.send(JSON.stringify({ v: 1, requestId, type, ...fields }));
      const response = await next();
      if (response.type !== "ack" || response.requestId !== requestId)
        throw new Error(`Unexpected response: ${JSON.stringify(response)}`);
    },
    async state(timeoutMs = 5000): Promise<RoomSnapshot> {
      const message = await next(timeoutMs);
      if (message.type !== "room_state") throw new Error("Expected room state");
      return message.room;
    },
    next,
  };
}

try {
  const peers = await Promise.all(
    Array.from({ length: mode === "matgo" ? 2 : 3 }, () => connect()),
  );
  const host = peers[0]!;
  await host.command("create_room", {
    settings: { mode, roundLimit: rounds, bonusCards: values.bonuses },
  });
  let views = [await host.state()];
  const { roomId, roomCode } = views[0]!;
  for (const [i, peer] of peers.slice(1).entries()) {
    await peer.command("join_room", { roomCode });
    views = await Promise.all(peers.slice(0, i + 2).map((p) => p.state()));
  }
  await host.command("start_match", { roomId });
  views = await Promise.all(peers.map((p) => p.state()));
  for (const peer of peers) {
    await peer.command("contribute_nonce", { roomId, nonce: randomBytes(32).toString("hex") });
    views = await Promise.all(peers.map((p) => p.state()));
  }
  const manifest = views[0]!.manifest!;
  const manifestHash = views[0]!.manifestHash;
  for (const peer of peers) {
    await peer.command("ack_start", { roomId, manifestHash });
    views = await Promise.all(peers.map((p) => p.state()));
  }

  if (values.reconnect) {
    const index = 1;
    const previous = views[index]!;
    const token = peers[index]!.token;
    peers[index]!.socket.close();
    const survivors = peers.filter((_, i) => i !== index);
    for (const survivor of survivors) {
      const disconnected = await survivor.state();
      if (!disconnected.disconnected.includes(previous.self)) throw new Error("Seat not reserved");
    }
    peers[index] = await connect(token);
    views = await Promise.all(peers.map((p) => p.state()));
    const restored = views[index]!;
    if (
      restored.self !== previous.self ||
      JSON.stringify(restored.view) !== JSON.stringify(previous.view)
    )
      throw new Error("Recovered state mismatch");
    console.log("Reconnected: same seat, private view and match revision.");
  }

  if (values.timeout || values.forfeit) {
    const state = views[0]!;
    if (!state.view || !state.clock) throw new Error("Match is not active; use multiple rounds");
    const pending = state.clock.pendingPlayers;
    const reason = values.forfeit
      ? "resignation"
      : state.phase === "playing"
        ? "turn_timeout"
        : "ready_timeout";
    if (values.forfeit) {
      await host.command("forfeit_match", { roomId, revision: state.view.revision });
    } else {
      console.log(`Waiting for ${state.clock.kind} timeout (${state.clock.remainingMs} ms)`);
    }
    const outcomes = await Promise.all(peers.map((p) => p.state(state.clock!.remainingMs + 5000)));
    const result = outcomes[0]!.forfeit;
    const expected = values.forfeit ? [state.self] : pending;
    if (
      outcomes.some(
        (s) => s.phase !== "forfeited" || JSON.stringify(s.forfeit) !== JSON.stringify(result),
      ) ||
      result?.reason !== reason ||
      JSON.stringify(result.forfeited) !== JSON.stringify(expected)
    )
      throw new Error("Unexpected administrative outcome");
    const requestId = `proof-${++request}`;
    host.socket.send(JSON.stringify({ v: 1, requestId, type: "get_proof", roomId }));
    const proof = await host.next();
    if (proof.type !== "error" || proof.code !== "WRONG_PHASE")
      throw new Error("Incomplete proof exposed");
    console.log(
      JSON.stringify(
        { mode, phase: "forfeited", outcome: result, completedProofAvailable: false },
        null,
        2,
      ),
    );
  } else {
    let actionsPlayed = 0;
    let roundsReported = 0;
    const start = performance.now();
    for (let step = 0; step < rounds * 500; step++) {
      const state = views[0]!;
      const match = state.view!;
      if (views.some((s) => s.view?.revision !== match.revision))
        throw new Error("Revision mismatch");
      if (match.history.length > roundsReported) {
        roundsReported = match.history.length;
        console.log(`Round ${roundsReported}/${rounds} completed (revision ${match.revision})`);
      }
      if (state.phase === "finished") {
        await host.command("get_proof", { roomId });
        const message = await host.next();
        if (message.type !== "match_proof") throw new Error("Expected match proof");
        const result = verifyFairMatch(message.proof, manifest);
        console.log(
          JSON.stringify(
            {
              mode,
              peers: peers.length,
              actionsPlayed,
              elapsedMs: Math.round(performance.now() - start),
              ...result,
            },
            null,
            2,
          ),
        );
        break;
      }
      if (state.phase === "round_over") {
        for (const peer of peers) {
          await peer.command("ready_next", { roomId, revision: match.revision });
          views = await Promise.all(peers.map((p) => p.state()));
        }
      } else {
        const actor = views.findIndex((s) => s.view!.legalActions.length > 0);
        if (actor < 0) throw new Error("No legal action");
        const legal = views[actor]!.view!.legalActions;
        await peers[actor]!.command("play_action", {
          roomId,
          revision: match.revision,
          action: legal[actionsPlayed % legal.length],
        });
        actionsPlayed++;
        views = await Promise.all(peers.map((p) => p.state()));
      }
      if (step === rounds * 500 - 1) throw new Error("Match did not finish");
    }
  }
} finally {
  for (const socket of sockets) socket.close();
}
