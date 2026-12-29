"use client";

import type { ReactNode } from "react";
import { LocalSeat, TableStylePicker, useTableStyle } from "../table-style.tsx";
import { SoundButton } from "../sound-button.tsx";
import Link from "next/link";
import styles from "./app-shell.module.css";
import { Button } from "../ui/button.tsx";
import type { GameSession } from "../../hooks/use-game-session.ts";

export function AppShell({ session, children }: { session: GameSession; children: ReactNode }) {
  const { state, configurationError, reconnect, newGuest } = session;
  const room = state.room;
  const tableStyle = useTableStyle();
  return (
    <main
      data-cloth={tableStyle.cloth}
      className={room ? "game-shell" : "lobby-shell"}
      data-connection={state.connection}
    >
      {(!room?.view || state.connection !== "connected") && (
        <header>
          {room && !room.view && (
            <div className={styles["site-brand"]}>
              <span className={styles["brand-seal"]} aria-hidden="true" />
              <span>
                Go-Stop
                <span className={styles["brand-korean"]} lang="ko">
                  고스톱
                </span>
              </span>
            </div>
          )}
          {!room && (
            <Link className={styles["learn-link"]} href="/learn">
              How to play
            </Link>
          )}
          {!room && (
            <a
              className={styles["account-link"]}
              href="#account"
              onClick={() => {
                const drawer = document.getElementById("account");
                if (drawer instanceof HTMLDetailsElement) drawer.open = true;
              }}
            >
              Account
            </a>
          )}
          {!room && <TableStylePicker style={tableStyle} sound={session.sound} />}
          {!room?.view && <SoundButton sound={session.sound} />}
          {state.connection !== "connected" && !configurationError && (
            <div className={styles.connection} role="status">
              {state.connection === "offline"
                ? "Connection lost"
                : state.connection === "recovering"
                  ? "Reconnecting…"
                  : "Connecting…"}
            </div>
          )}
        </header>
      )}
      {configurationError && (
        <p role="alert" className="notice">
          {configurationError}
        </p>
      )}
      {state.notice && (
        <p role="status" className="notice">
          {state.notice}
        </p>
      )}
      {state.handshakeError && (
        <p role="alert" className="notice">
          Shuffle verification: {state.handshakeError}
        </p>
      )}
      <LocalSeat.Provider value={tableStyle}>{children}</LocalSeat.Provider>
      <footer>
        {state.connection !== "connected" && (
          <Button variant="quiet" disabled={!!configurationError} onClick={() => reconnect()}>
            Reconnect
          </Button>
        )}
        <Button
          variant="quiet"
          disabled={!!configurationError}
          onClick={() => {
            if (
              !room ||
              window.confirm("Abandon this session? Your seat may remain reserved until timeout.")
            )
              newGuest();
          }}
        >
          New session
        </Button>
        <span className="muted">No account required</span>
        <Link className={styles.credits} href="/credits">
          Artwork credits
        </Link>
      </footer>
    </main>
  );
}
