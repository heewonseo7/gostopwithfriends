import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RoomSnapshot } from "../../../packages/protocol/src/index.ts";
import { readLook, AccountLook, LocalSeat } from "../components/table-style.tsx";
import { AppShell } from "../components/layout/app-shell.tsx";
import { LobbyScreen } from "../features/lobby/lobby-screen.tsx";
import { RoomScreen } from "../features/room/room-screen.tsx";
import type { GameSession } from "../hooks/use-game-session.ts";
import { initialClientState } from "../lib/multiplayer.ts";

const idleRoom: RoomSnapshot = {
  roomId: "room-test",
  roomCode: "INVITE",
  roomRevision: 1,
  settings: { mode: "matgo", roundLimit: 1, bonusCards: false },
  phase: "lobby",
  failureReason: null,
  clock: null,
  forfeit: null,
  host: "host",
  players: ["host"],
  disconnected: [],
  self: "host",
  contributed: [],
  acknowledged: [],
  readyNext: [],
  commitment: null,
  manifest: null,
  manifestHash: null,
  view: null,
};

function session(room: RoomSnapshot | null, busy = false): GameSession {
  return {
    state: { ...initialClientState, connection: busy ? "recovering" : "connected", room },
    feedback: null,
    dealId: null,
    sound: {
      enabled: true,
      level: "full",
      toggle: () => {},
      select: () => {},
      preview: () => true,
    },
    busy,
    send: () => false,
    configurationError: "",
    reconnect: () => {},
    newGuest: () => {},
  };
}

function lobby(busy: boolean, queue: RoomSnapshot["settings"]["mode"] | null = null) {
  const s = session(null, busy);
  return renderToStaticMarkup(
    createElement(AppShell, {
      session: s,
      children: createElement(LobbyScreen, {
        busy,
        queue,
        send: s.send,
        form: {
          mode: "gostop",
          setMode: () => {},
          rounds: 3,
          setRounds: () => {},
          bonuses: true,
          setBonuses: () => {},
          cupRule: "auto",
          setCupRule: () => {},
          code: "INVITE",
          setCode: () => {},
        },
      }),
    }),
  );
}

function roomMarkup(room: RoomSnapshot, busy = false) {
  return renderToStaticMarkup(createElement(RoomScreen, { room, session: session(room, busy) }));
}

describe("frontend screens", () => {
  it("deals a decorative hand only in the idle lobby and keeps the game options visible", () => {
    const html = lobby(false);
    expect(html).toContain('data-opening="true"');
    expect(html).toContain('data-cloth="blue"');
    expect(html).toContain('data-season="spring"');
    expect(html).toContain('aria-label="Cherry blossom courtyard"');
    for (const name of ["Bori", "Hodu", "Dali"])
      expect(html).toContain('aria-label="Play with ' + name + '"');
    expect(html).toContain('aria-label="Change scenery, Spring"');
    expect(html).toContain('data-expression="happy"');
    expect(html).not.toContain("data-character=");
    expect(html).toContain("Seasonal art");
    expect(html).toContain('aria-label="Replay opening deal"');
    expect(html).toContain('aria-describedby="quick-rules"');
    expect(html).toContain("3 rounds · Bonus");
    expect(html).toContain("September cup");
    expect(html).toContain("Double Pi");
    expect(lobby(false, "matgo")).not.toContain("data-opening");
  });

  it("greets players as a private room fills", () => {
    expect(roomMarkup(idleRoom)).toContain('src="/assets/characters/crane.svg"');
    expect(roomMarkup({ ...idleRoom, players: ["host", "guest"] })).toContain(
      'src="/assets/characters/crane.svg#cheer"',
    );
  });

  it("greets friends at the table using only the local portrait and public seat count", () => {
    const render = (room: RoomSnapshot) =>
      renderToStaticMarkup(
        createElement(
          LocalSeat.Provider,
          { value: { portrait: "spring", motion: false, open: () => {} } },
          createElement(RoomScreen, { room, session: session(room) }),
        ),
      );
    const alone = render(idleRoom);
    expect(alone).toContain("Open seat");
    expect(alone).toContain('data-expression="idle"');
    const together = render({ ...idleRoom, players: ["host", "guest"] });
    expect(together).not.toContain("Open seat");
    expect(together).toContain('data-expression="celebrating"');
    expect(together).not.toContain("data-animate");
    expect(together.match(/data-expression=/g)).toHaveLength(1);
    expect(together).toContain("Player 2");
    expect(render({ ...idleRoom, players: ["host", "guest"], disconnected: ["guest"] })).toContain(
      "Waiting for everyone to reconnect.",
    );
  });
  it("renders guest room controls without requiring an account", () => {
    const html = lobby(false);
    expect(html).toContain("No account required");
    expect(html).toContain('id="account"');
    expect(html).toMatch(/<button[^>]*>Quick play/);
    expect(html).toMatch(/<button[^>]*value="practice"[^>]*>Practice with bots/);
    expect(html).toMatch(/<button[^>]*>Create room/);
    expect(html).toMatch(/<button[^>]*>Join room/);
    expect(html).toMatch(/<input[^>]*name="mode"[^>]*checked[^>]*value="gostop"/);
  });

  it("hides healthy connection telemetry and keeps actionable recovery status", () => {
    const html = lobby(false);
    expect(html).not.toContain(">connected<");
    expect(html).not.toContain(">Connecting…<");
    expect(html).not.toContain(">Reconnecting…<");
    expect(html).not.toMatch(/<button[^>]*>Reconnect<\/button>/);
    const recovering = lobby(true);
    expect(recovering).toContain("Reconnecting…");
    expect(recovering).toMatch(/<button[^>]*>Reconnect<\/button>/);
  });

  it("disables both lobby actions while the connection is busy", () => {
    const html = lobby(true);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Create room/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Join room/);
  });

  it("offers cancellation while queued and hides private room actions", () => {
    const html = lobby(false, "gostop");
    expect(html).toContain("Finding Go-Stop players");
    expect(html).toMatch(/<button[^>]*>Cancel search/);
    expect(html).not.toMatch(/<button[^>]*>Create room/);
    expect(html).not.toMatch(/<button[^>]*>Join room/);
  });
  it("does not display an invitation code for an already matched public room", () => {
    const html = roomMarkup({ ...idleRoom, matchmade: true, phase: "contributing" });
    expect(html).toContain("Public match details");
    expect(html).not.toContain('value="INVITE"');
  });

  it("limits bot invitations to private three-player hosts and hides invite controls once seated", () => {
    const room = {
      ...idleRoom,
      settings: { ...idleRoom.settings, mode: "gostop" as const },
      players: ["host", "second"],
    };
    expect(roomMarkup(room)).toContain("Practice with a bot");
    expect(roomMarkup({ ...room, self: "second" })).not.toContain("Practice with a bot");
    const practice = roomMarkup({
      ...room,
      phase: "contributing",
      players: [...room.players, "bot"],
      botPlayers: ["bot"],
    });
    expect(practice).toContain("Crane · Bot");
    expect(practice).not.toContain("Copy link");
    expect(practice).not.toContain('data-testid="room-id"');
    expect(roomMarkup(idleRoom)).toContain("Copy link");
  });
  it("shows the invite code rather than the internal match ID", () => {
    const html = roomMarkup(idleRoom);
    expect(html).toContain('value="INVITE"');
    expect(html).not.toContain('value="room-test"');
  });

  it("only allows a connected host with a full room to start", () => {
    const fullRoom = { ...idleRoom, players: ["host", "guest"] };
    expect(roomMarkup(idleRoom)).toMatch(/<button[^>]*disabled=""[^>]*>Start match/);
    expect(roomMarkup(fullRoom)).toContain("<button>Start match</button>");
    expect(roomMarkup(fullRoom, true)).toMatch(/<button[^>]*disabled=""[^>]*>Start match/);
    expect(roomMarkup({ ...fullRoom, disconnected: ["guest"] })).toMatch(
      /<button[^>]*disabled=""[^>]*>Start match/,
    );
    expect(roomMarkup({ ...fullRoom, self: "guest" })).not.toContain("Start match");
  });
});

describe("personal table settings", () => {
  it("restores only known preset names", () => {
    for (const portrait of ["spring", "summer", "autumn"])
      expect(readLook("blue", portrait)).toEqual({ cloth: "blue", portrait });
    expect(readLook("pine", "crane")).toEqual({ cloth: "pine", portrait: "crane" });
    expect(readLook("plum", "chick")).toEqual({ cloth: "plum", portrait: "chick" });
    expect(readLook("blue", "fawn")).toEqual({ cloth: "blue", portrait: "fawn" });
    for (const invalid of ["constructor", "__proto__", "toString", "url(example)", null]) {
      expect(readLook(invalid, invalid)).toEqual({ cloth: "blue", portrait: null });
    }
    expect(readLook("night", "invalid")).toEqual({ cloth: "night", portrait: null });
  });
  it("offers one keyboard-selectable default for each guest preference", () => {
    const picker = lobby(false)
      .split('aria-labelledby="table-style-title"')[1]!
      .split("</dialog>")[0]!;
    for (const [name, count] of [
      ["portrait", 17],
      ["cloth", 4],
      ["volume", 3],
    ] as const) {
      const choices = (picker.match(/<input[^>]*>/g) ?? []).filter((tag) =>
        tag.includes('name="' + name + '"'),
      );
      expect(choices).toHaveLength(count);
      expect(choices.filter((tag) => tag.includes("checked"))).toHaveLength(1);
    }
    expect(picker).toContain("Try a card");
    expect(picker).not.toContain("data-card-id");
  });
  it("shows the same local preset in the signed-in shortcut without requiring profile data", () => {
    const shortcut = renderToStaticMarkup(
      createElement(
        LocalSeat.Provider,
        { value: { portrait: "bird", open: () => {} } },
        createElement(AccountLook),
      ),
    );
    expect(shortcut).toContain('data-motif="bird"');
    expect(shortcut).toContain('aria-haspopup="dialog"');
  });
});
