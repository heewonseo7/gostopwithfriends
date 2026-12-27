"use client";

import { useEffect, useRef, useState } from "react";
import { createGuestClient } from "../lib/multiplayer.ts";
import type { RoomCommand } from "../lib/multiplayer.ts";
import { initialPresentation, updatePresentation } from "../lib/turn-feedback.ts";

const serverUrl = process.env.NEXT_PUBLIC_GAME_SERVER_URL || "http://localhost:3001";

export function useGameSession() {
  const [{ client: state, feedback, dealId }, setPresentation] = useState(initialPresentation);
  const [configurationError, setConfigurationError] = useState("");
  const client = useRef<ReturnType<typeof createGuestClient> | null>(null);
  useEffect(() => {
    if (!window.isSecureContext) {
      setConfigurationError("Use localhost or HTTPS for secure shuffle verification.");
      return;
    }
    try {
      const connection = createGuestClient({
        url: serverUrl,
        storage: {
          getItem: (key) => window.sessionStorage.getItem(key),
          setItem: (key, value) => window.sessionStorage.setItem(key, value),
          removeItem: (key) => window.sessionStorage.removeItem(key),
        },
        onChange: (next) => setPresentation((previous) => updatePresentation(previous, next)),
      });
      client.current = connection;
      connection.start();
      return () => {
        connection.stop();
        client.current = null;
      };
    } catch (error) {
      setConfigurationError(error instanceof Error ? error.message : "Invalid configuration");
    }
  }, []);
  const busy = state.connection !== "connected" || state.pending !== null;
  const send = (value: RoomCommand) => client.current?.command(value) ?? false;

  return {
    state,
    feedback,
    dealId,
    busy,
    send,
    configurationError,
    reconnect: () => client.current?.reconnect(),
    newGuest: () => client.current?.newGuest(),
  };
}

export type GameSession = ReturnType<typeof useGameSession>;
