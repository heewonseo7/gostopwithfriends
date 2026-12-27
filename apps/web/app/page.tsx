"use client";

import { AppShell } from "../components/layout/app-shell.tsx";
import { LobbyScreen, useLobbyForm } from "../features/lobby/lobby-screen.tsx";
import { RoomScreen } from "../features/room/room-screen.tsx";
import { useGameSession } from "../hooks/use-game-session.ts";

export default function Home() {
  const session = useGameSession();
  const lobbyForm = useLobbyForm();

  return (
    <AppShell session={session}>
      {session.state.room ? (
        <RoomScreen room={session.state.room} session={session} />
      ) : (
        <LobbyScreen
          busy={session.busy}
          send={session.send}
          form={lobbyForm}
          queue={session.state.queue}
        />
      )}
    </AppShell>
  );
}
