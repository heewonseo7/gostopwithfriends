import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { setTimeout as pause } from "node:timers/promises";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CardInteraction } from "../components/card-interaction.tsx";
import { boardControls } from "../lib/board-controls.ts";
import { CaptureScores } from "../components/capture-scores.tsx";
import { RoundSettlement } from "../components/round-settlement.tsx";
import { captureDisplay } from "../lib/score-display.ts";
import { initialPresentation, updatePresentation } from "../lib/turn-feedback.ts";
import { createGameServer } from "../../server/src/server.ts";
import { fingerprintStartManifest, verifyFairMatch } from "../../server/src/fairness.ts";
import { createGuestClient, initialClientState, socketUrl } from "../lib/multiplayer.ts";
import type { ClientState, RoomCommand } from "../lib/multiplayer.ts";
import { validateManifest } from "../lib/fairness.ts";
import type { FairnessRecord } from "../lib/fairness.ts";

let server: ReturnType<typeof createGameServer>;
let url: string;
const clients: ReturnType<typeof createGuestClient>[] = [];

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
}

async function until(check: () => unknown) {
  const end = Date.now() + 5000;
  while (!check() && Date.now() < end) await pause(5);
  expect(check()).toBeTruthy();
}

function guest(storage = memoryStorage(), getAccessToken?: () => Promise<string | null>) {
  let state = initialClientState;
  let presentation = initialPresentation;
  const client = createGuestClient({
    url,
    storage,
    retryMs: 10,
    ...(getAccessToken ? { getAccessToken } : {}),
    onChange: (next) => {
      state = next;
      presentation = updatePresentation(presentation, next);
    },
  });
  clients.push(client);
  client.start();
  return {
    client,
    storage,
    state: () => state,
    feedback: () => presentation.feedback,
    async send(command: RoomCommand) {
      expect(client.command(command)).toBe(true);
      await until(() => state.pending === null);
      expect(state.notice).toBeNull();
    },
  };
}

beforeEach(async () => {
  server = createGameServer({
    // Use the production heartbeat; dedicated transport tests cover short heartbeat intervals.
    reconnectGraceMs: 3000,
    messageRate: 1000,
    messageBurst: 1000,
    ipMessageRate: 10000,
    ipMessageBurst: 10000,
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  for (const client of clients.splice(0)) client.stop();
  await server.shutdown();
});

it("normalizes the socket endpoint and rejects unsafe configuration", () => {
  expect(socketUrl("https://example.com")).toBe("wss://example.com/ws");
  expect(socketUrl("http://localhost:3001/ws")).toBe("ws://localhost:3001/ws");
  expect(() => socketUrl("https://user:pass@example.com")).toThrow();
  expect(() => socketUrl("ftp://example.com")).toThrow();
});

it("recovers an expired saved guest credential", async () => {
  const storage = memoryStorage();
  const key = `gostop.guest.v1:${socketUrl(url)}`;
  storage.setItem(key, JSON.stringify({ token: "0".repeat(64), fairness: null }));
  const a = guest(storage);
  await until(() => a.state().connection === "connected");
  expect(a.state().room).toBeNull();
  expect(JSON.parse(storage.getItem(key)!).token).not.toBe("0".repeat(64));
});

it("joins, verifies the shuffle, resumes a seat, plays two rounds, and audits the proof", async () => {
  const a = guest();
  let b = guest();
  await until(() => a.state().connection === "connected" && b.state().connection === "connected");
  await a.send({
    type: "create_room",
    settings: { mode: "matgo", roundLimit: 2, bonusCards: true },
  });
  const { roomId, roomCode } = a.state().room!;
  await b.send({ type: "join_room", roomCode: roomCode.toLowerCase() });
  await until(() => a.state().room?.players.length === 2);
  expect(a.state().room!.self).not.toBe(b.state().room!.self);
  expect(a.client.command({ type: "start_match", roomId })).toBe(true);
  await until(() => [a, b].every((g) => !!g.state().room?.view && g.state().pending === null));
  expect(a.state().retainedManifest).toEqual(b.state().retainedManifest);
  const original = a.state().room!;
  const markup = renderToStaticMarkup(
    createElement(CardInteraction, {
      room: original,
      busy: true,
      onAction: () => false,
    }),
  );
  expect(markup).toContain("Your hand");
  expect(markup).not.toContain("<button");
  expect(markup).not.toContain('data-card-id="undefined"');
  const manifest = a.state().retainedManifest!;
  expect(fingerprintStartManifest(manifest)).toBe(original.manifestHash);
  const record: FairnessRecord = JSON.parse(
    a.storage.getItem(`gostop.guest.v1:${socketUrl(url)}`)!,
  ).fairness;
  await expect(validateManifest(original, record)).resolves.toEqual(manifest);
  await expect(
    validateManifest({ ...original, manifestHash: "0".repeat(64) }, record),
  ).rejects.toThrow("hash mismatch");
  await expect(validateManifest(original, { ...record, nonce: "0".repeat(64) })).rejects.toThrow(
    "expected contributions",
  );
  expect(
    original.view!.round.hand.every((id) => !b.state().room!.view!.round.hand.includes(id)),
  ).toBe(true);

  const seat = b.state().room!.self;
  const revision = b.state().room!.view!.revision;
  b.client.stop();
  await until(() => a.state().room?.disconnected.includes(seat));
  b = guest(b.storage);
  await until(
    () =>
      b.state().connection === "connected" &&
      b.state().room?.self === seat &&
      !a.state().room?.disconnected.length,
  );
  expect(b.state().room!.view!.revision).toBe(revision);
  expect(b.state().retainedManifest).toEqual(manifest);
  expect(b.feedback()).toBeNull();
  expect(a.feedback()).toBeNull();
  for (let i = 0; i < 300 && a.state().room!.phase !== "finished"; i++) {
    await until(
      () =>
        a.state().room?.roomRevision === b.state().room?.roomRevision &&
        [a, b].every((g) => g.state().pending === null),
    );
    if (a.state().room!.phase === "finished") break;
    if (a.state().room!.phase === "round_over") {
      for (const g of [a, b]) {
        const room = g.state().room!;
        if (!room.readyNext.includes(room.self))
          await g.send({ type: "ready_next", roomId, revision: room.view!.revision });
      }
    } else {
      const active = [a, b].find((g) => g.state().room!.view!.legalActions.length);
      expect(active).toBeDefined();
      const activeRoom = active!.state().room!;
      const view = activeRoom.view!;
      const controls = boardControls(activeRoom, false, null);
      const reachable = [...controls.globalActions, ...controls.tableActions.values()];
      for (const card of controls.selectable) {
        const selected = boardControls(activeRoom, false, card);
        reachable.push(...selected.selectedActions, ...selected.tableActions.values());
      }
      expect(new Set(reachable)).toEqual(new Set(view.legalActions));
      const action = reachable.find((action) => action.type === "stop") ?? reachable[0]!;
      await active!.send({ type: "play_action", roomId, revision: view.revision, action });
      await until(
        () =>
          a.state().room?.view?.revision === view.revision + 1 &&
          b.state().room?.view?.revision === view.revision + 1,
      );
      expect(a.feedback()).not.toBeNull();
      expect(a.feedback()).toEqual(b.feedback());
      expect(a.feedback()?.actor).toBe(activeRoom.self);
    }
  }
  await until(() => a.state().room?.phase === "finished" && b.state().room?.phase === "finished");
  const finished = a.state().room!;
  for (const player of finished.view!.round.players) {
    const score = finished.view!.round.scores.find((s) => s.id === player.id)!.score;
    const display = captureDisplay(player.captured, score);
    expect(display.categories.flatMap((category) => category.cards).sort()).toEqual(
      [...player.captured].sort(),
    );
    expect(
      display.categories.reduce((sum, category) => sum + category.points, 0) +
        display.combinations.reduce((sum, combo) => sum + combo.points, 0),
    ).toBe(score.total);
  }
  expect(renderToStaticMarkup(createElement(CaptureScores, { room: finished }))).toContain(
    "round-score",
  );
  const settlement = renderToStaticMarkup(createElement(RoundSettlement, { room: finished }));
  expect(settlement).toContain("Round 2 settlement");
  expect(settlement).toContain("Previous rounds (1)");
  await a.send({ type: "get_proof", roomId });
  expect(verifyFairMatch(a.state().proof, manifest)).toMatchObject({
    verified: true,
    anchored: true,
    rounds: 2,
  });
  await a.send({ type: "leave_room", roomId });
  expect(a.state().room).toBeNull();
}, 15000);

it("attaches a signed-in account only on room entry and never saves the access token in guest recovery storage", async () => {
  await server.shutdown();
  const verified: string[] = [];
  const recorded: import("../../server/src/accounts.ts").MatchResultRow[] = [];
  const token = "signed.in.account";
  const account = "11111111-1111-4111-8111-111111111111";
  server = createGameServer({
    accounts: {
      async verify(accessToken) {
        verified.push(accessToken);
        return accessToken === token ? account : null;
      },
      record(rows) {
        recorded.push(...rows);
      },
    },
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const a = guest(memoryStorage(), async () => token);
  const b = guest();
  await until(() => a.state().connection === "connected" && b.state().connection === "connected");
  await a.send({
    type: "create_room",
    settings: { mode: "matgo", roundLimit: 1, bonusCards: false },
  });
  const { roomId, roomCode } = a.state().room!;
  await b.send({ type: "join_room", roomCode });
  await until(() => a.state().room?.players.length === 2);
  expect(verified).toEqual([token]);
  expect(a.storage.getItem(`gostop.guest.v1:${socketUrl(url)}`)).not.toContain(token);
  expect(JSON.stringify(a.state())).not.toContain(account);
  expect(a.client.command({ type: "start_match", roomId })).toBe(true);
  await until(() => [a, b].every((g) => !!g.state().room?.view && g.state().pending === null));
  if (a.state().room!.phase === "playing") {
    await a.send({ type: "forfeit_match", roomId, revision: a.state().room!.view!.revision });
    await until(() => b.state().room?.phase === "forfeited");
  }
  expect(verified).toEqual([token]);
  expect(recorded).toHaveLength(1);
  expect(recorded[0]).toMatchObject({ match_id: roomId, player_id: account });
  await a.send({ type: "leave_room", roomId });
  expect(recorded).toHaveLength(1);
});

it.each(["matgo", "gostop"] as const)(
  "matches public %s clients, automatically verifies and plays a round",
  async (mode) => {
    const peers = Array.from({ length: mode === "matgo" ? 2 : 3 }, () => guest());
    await until(() => peers.every((g) => g.state().connection === "connected"));
    for (const g of peers.slice(0, -1)) {
      await g.send({ type: "join_queue", mode });
      expect(g.state().queue).toBe(mode);
      expect(g.state().room).toBeNull();
    }
    const last = peers.at(-1)!;
    expect(last.client.command({ type: "join_queue", mode })).toBe(true);
    await until(() => peers.every((g) => !!g.state().room?.view && g.state().pending === null));
    const roomId = peers[0]!.state().room!.roomId;
    expect(
      peers.every(
        (g) =>
          g.state().queue === null &&
          g.state().room!.matchmade === true &&
          g.state().room!.roomId === roomId,
      ),
    ).toBe(true);
    const manifest = peers[0]!.state().retainedManifest;
    expect(manifest).not.toBeNull();
    expect(
      peers.every((g) => JSON.stringify(g.state().retainedManifest) === JSON.stringify(manifest)),
    ).toBe(true);
    for (let i = 0; i < 120 && peers[0]!.state().room!.phase === "playing"; i++) {
      const actor = peers.find((g) => g.state().room?.view?.legalActions.length)!;
      const view = actor.state().room!.view!;
      const action = view.legalActions.find((a) => a.type === "stop") ?? view.legalActions[0]!;
      await actor.send({ type: "play_action", roomId, revision: view.revision, action });
      await until(() => peers.every((g) => g.state().room?.view?.revision === view.revision + 1));
    }
    await until(() => peers.every((g) => g.state().room?.phase === "finished"));
    await peers[0]!.send({ type: "get_proof", roomId });
    expect(verifyFairMatch(peers[0]!.state().proof, manifest)).toMatchObject({
      verified: true,
      rounds: 1,
    });
  },
);

it("cancels a queue and resumes an interrupted search only as an idle session", async () => {
  let a = guest();
  await until(() => a.state().connection === "connected");
  await a.send({ type: "join_queue", mode: "gostop" });
  expect(a.state().queue).toBe("gostop");
  await a.send({ type: "leave_queue" });
  expect(a.state().queue).toBeNull();
  await a.send({ type: "join_queue", mode: "matgo" });
  a.client.stop();
  await until(() => server.diagnostics().queuedSessions === 0);
  a = guest(a.storage);
  await until(() => a.state().connection === "connected");
  expect(a.state().queue).toBeNull();
  expect(a.state().room).toBeNull();
  expect(a.state().notice).toBeNull();
  await a.send({
    type: "create_room",
    settings: { mode: "matgo", roundLimit: 1, bonusCards: false },
  });
  expect(a.state().room?.phase).toBe("lobby");
});

it.each(["matgo", "gostop"] as const)(
  "starts %s practice with a verified manifest and no account lookup",
  async (mode) => {
    let requested = false;
    const a = guest(memoryStorage(), async () => {
      requested = true;
      return null;
    });
    await until(() => a.state().connection === "connected");
    await a.send({ type: "start_practice", settings: { mode, bonusCards: true, roundLimit: 1 } });
    await until(() => a.state().room?.view && a.state().pending === null);
    const { room, retainedManifest } = a.state();
    expect(requested).toBe(false);
    expect(room?.botPlayers).toHaveLength(mode === "matgo" ? 1 : 2);
    expect(room?.manifestHash).toBe(fingerprintStartManifest(retainedManifest!));
    expect(room?.view?.round).not.toHaveProperty("deck");
    expect(room?.view?.round.players.every((p) => !("hand" in p))).toBe(true);
  },
);
