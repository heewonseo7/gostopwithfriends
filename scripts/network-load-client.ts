import type { RoomSnapshot, ServerMessage } from "../packages/protocol/src/index.ts";
import { randomBytes } from "node:crypto";
import { verifyFairMatch } from "../apps/server/src/fairness.ts";
import { seededRandomInt } from "./random.ts";

interface Packet {
  readonly message: ServerMessage;
  readonly at: number;
  readonly bytes: number;
}
export function connectClient(url: string, timeoutMs = 30_000) {
  // Explicitly local: this tool is not a remote traffic generator.
  const target = new URL(url);
  if (target.protocol !== "ws:" || target.hostname !== "127.0.0.1")
    throw new Error("Local benchmark only");
  const socket = new WebSocket(url);
  const queue: Packet[] = [];
  let waiting: {
    resolve: (packet: Packet) => void;
    reject: (error: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;
  let failed: Error | null = null;
  let requestId = 0;
  let bytesIn = 0;
  let bytesOut = 0;
  function fail(error: Error) {
    failed ??= error;
    if (waiting) {
      clearTimeout(waiting.timer);
      waiting.reject(failed);
      waiting = null;
    }
  }
  const opened = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Socket open timeout")), timeoutMs);
    socket.addEventListener(
      "open",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
    socket.addEventListener(
      "error",
      () => {
        clearTimeout(timer);
        reject(new Error("Socket open failed"));
      },
      { once: true },
    );
    socket.addEventListener(
      "close",
      () => {
        clearTimeout(timer);
        reject(new Error("Socket closed before opening"));
      },
      { once: true },
    );
  });
  socket.addEventListener("error", () => fail(new Error("Socket error")));
  socket.addEventListener("close", () => fail(new Error("Socket closed")));
  socket.addEventListener("message", (event) => {
    if (typeof event.data !== "string") return fail(new Error("Unexpected binary message"));
    try {
      const packet = {
        message: JSON.parse(event.data) as ServerMessage,
        bytes: Buffer.byteLength(event.data),
        at: performance.now(),
      };
      bytesIn += packet.bytes;
      if (waiting) {
        clearTimeout(waiting.timer);
        waiting.resolve(packet);
        waiting = null;
      } else {
        if (queue.length >= 32) return fail(new Error("Unexpected message backlog"));
        queue.push(packet);
      }
    } catch {
      fail(new Error("Invalid server message"));
    }
  });
  async function next(): Promise<Packet> {
    if (failed) throw failed;
    const packet = queue.shift();
    if (packet) return packet;
    if (waiting) throw new Error("Overlapping reads");
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => fail(new Error("Server message timeout")), timeoutMs);
      waiting = { resolve, reject, timer };
    });
  }
  function transmit(type: string, fields: object = {}) {
    const id = `load-${++requestId}`;
    const data = JSON.stringify({ v: 1, requestId: id, type, ...fields });
    bytesOut += Buffer.byteLength(data);
    const at = performance.now();
    socket.send(data);
    return { id, at };
  }
  async function command(type: string, fields: object = {}) {
    const request = transmit(type, fields);
    const reply = await next();
    if (reply.message.type !== "ack" || reply.message.requestId !== request.id)
      throw new Error(
        `Command ${type} rejected: ${reply.message.type === "error" ? reply.message.code : reply.message.type}`,
      );
    return { elapsedMs: reply.at - request.at, sentAt: request.at };
  }
  async function state() {
    const packet = await next();
    if (packet.message.type !== "room_state")
      throw new Error(`Expected room state: ${packet.message.type}`);
    return { state: packet.message.room, at: packet.at, bytes: packet.bytes };
  }
  return {
    socket,
    async open() {
      await opened;
      const request = transmit("open_session");
      const ready = await next();
      if (
        ready.message.type !== "session_ready" ||
        ready.message.requestId !== request.id ||
        ready.message.roomId !== null
      )
        throw new Error("Session handshake failed");
    },
    command,
    state,
    next,
    traffic: () => ({ received: bytesIn, sent: bytesOut }),
    close() {
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)
        socket.close();
    },
  };
}
type Client = ReturnType<typeof connectClient>;

export interface ActionSample {
  readonly ackMs: number;
  readonly allViewsMs: number;
  readonly viewBytes: number;
}

export async function prepareMatch(
  clients: Client[],
  mode: "matgo" | "gostop",
  rounds: number,
  bonuses: boolean,
  seed: number,
) {
  const host = clients[0]!;
  await host.command("create_room", {
    settings: { mode, roundLimit: rounds, bonusCards: bonuses },
  });
  let states = [(await host.state()).state];
  const { roomId, roomCode } = states[0]!;
  async function collect(peers = clients) {
    const packets = await Promise.all(peers.map((p) => p.state()));
    states = packets.map((p) => p.state);
    return packets;
  }
  for (const [i, peer] of clients.slice(1).entries()) {
    await peer.command("join_room", { roomCode });
    await collect(clients.slice(0, i + 2));
  }
  const seats = states.map((s) => s.self);
  await host.command("start_match", { roomId });
  await collect();
  const commitment = states[0]!.commitment?.serverCommitment;
  for (const peer of clients) {
    await peer.command("contribute_nonce", { roomId, nonce: randomBytes(32).toString("hex") });
    await collect();
  }
  const manifest = states[0]!.manifest!;
  if (
    manifest.serverCommitment !== commitment ||
    states.some((s) => s.manifestHash !== states[0]!.manifestHash)
  )
    throw new Error("Commitment mismatch");
  for (const peer of clients) {
    await peer.command("ack_start", { roomId, manifestHash: states[0]!.manifestHash });
    await collect();
  }

  function validate() {
    const first = states[0]!;
    for (const [i, state] of states.entries()) {
      if (
        state.roomId !== roomId ||
        state.self !== seats[i] ||
        state.phase !== first.phase ||
        state.roomRevision !== first.roomRevision ||
        state.view?.revision !== first.view?.revision ||
        !state.view ||
        state.view.round.players.some((p) => "hand" in p) ||
        "deck" in state.view.round
      )
        throw new Error("Cross-room, private-view or revision mismatch");
    }
    return first;
  }

  const rng = seededRandomInt(seed);
  return {
    mode,
    async play(onAction: (sample: ActionSample) => void, thinkMs: number) {
      let actions = 0;
      for (let step = 0; step < rounds * 500; step++) {
        const state = validate();
        const view = state.view!;
        if (state.phase === "finished") {
          if (view.roundNumber !== rounds) throw new Error("Incomplete match");
          return actions;
        }
        if (state.phase === "round_over") {
          for (const peer of clients) {
            await peer.command("ready_next", { roomId, revision: view.revision });
            await collect();
          }
          continue;
        }
        if (state.phase !== "playing") throw new Error(`Unexpected phase ${state.phase}`);
        const actor = states.findIndex((s) => s.view!.legalActions.length > 0);
        if (actor < 0) throw new Error("No legal action");
        const legal = states[actor]!.view!.legalActions;
        if (thinkMs) await new Promise<void>((resolve) => setTimeout(resolve, thinkMs));
        const reply = await clients[actor]!.command("play_action", {
          roomId,
          revision: view.revision,
          action: legal[rng(legal.length)],
        });
        const packets = await collect();
        if (validate().view!.revision <= view.revision)
          throw new Error("Match revision did not advance");
        onAction({
          ackMs: reply.elapsedMs,
          allViewsMs: Math.max(...packets.map((p) => p.at)) - reply.sentAt,
          viewBytes: packets.reduce((sum, p) => sum + p.bytes, 0),
        });
        actions++;
      }
      throw new Error("Match action limit exceeded");
    },
    async verify() {
      await host.command("get_proof", { roomId });
      const packet = await host.next();
      if (packet.message.type !== "match_proof" || packet.message.roomId !== roomId)
        throw new Error("Missing proof");
      if (!verifyFairMatch(packet.message.proof, manifest).verified)
        throw new Error("Proof verification failed");
    },
    async leave() {
      for (const [i, client] of clients.entries()) {
        await client.command("leave_room", { roomId });
        await Promise.all(clients.slice(i + 1).map((p) => p.state()));
      }
    },
  };
}
