"use client";

import type { ReactNode } from "react";
import { LocalSeat, TableStylePicker, useTableStyle } from "../table-style.tsx";
import {
  Scenery,
  seasonColors,
  SeasonalMat,
  SceneChooser,
  TableScenery,
} from "../seasonal-mat.tsx";
import { SoundButton } from "../sound-button.tsx";
import Link from "next/link";
import styles from "./app-shell.module.css";
import { Button } from "../ui/button.tsx";
import type { GameSession } from "../../hooks/use-game-session.ts";

export function AppShell({ session, children }: { session: GameSession; children: ReactNode }) {
  const { state, configurationError, reconnect, newGuest } = session;
  const room = state.room;
  const tableStyle = useTableStyle();
  const { season, motion, choose } = tableStyle;
  const scene = season !== "classic" ? { season, motion, choose } : null;
  const atTable = !!(scene && room?.view);
  return (
    <main
      data-cloth={tableStyle.cloth}
      data-table-scene={atTable ? scene?.season : undefined}
      data-season={!room ? scene?.season : undefined}
      style={!room && scene ? seasonColors(scene.season) : undefined}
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
          {!room && scene && <SceneChooser {...scene} />}
          {!room && (
            <Link className={styles["learn-link"]} href="/learn">
              <svg
                viewBox="0 0 24 24"
                width="21"
                height="21"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.65"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 6C9 4 6 3.6 2 4.5V19c4-1 7-.6 10 1.2 3-1.8 6-2.2 10-1.2V4.5C18 3.6 15 4 12 6Zm0 0v14" />
              </svg>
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
      <LocalSeat.Provider
        value={{
          portrait: tableStyle.activePortrait,
          visitors: tableStyle.visitors,
          open: tableStyle.open,
          motion,
        }}
      >
        <Scenery.Provider value={scene}>
          {atTable && scene && <TableScenery scene={scene} />}
          {!room && scene && <SeasonalMat waiting={!!state.queue} />}
          {children}
        </Scenery.Provider>
      </LocalSeat.Provider>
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
