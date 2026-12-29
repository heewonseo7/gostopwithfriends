"use client";

import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import type { AccountClient, MatchResult, MatchStatistics } from "../lib/account.ts";
import { Button } from "./ui/button.tsx";
import styles from "./match-history.module.css";

type HistoryState =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; stats: MatchStatistics; rows: MatchResult[]; count: number };

export function MatchHistory({ client, session }: { client: AccountClient; session: Session }) {
  const [offset, setOffset] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [state, setState] = useState<HistoryState>({ kind: "loading" });
  // Pin each fetch to its initiating identity and never render late results for a different user.
  useEffect(() => {
    let active = true;
    setState({ kind: "loading" });
    Promise.all([client.statistics(session), client.history(session, offset)]).then(
      ([stats, rows]) => {
        if (active) setState({ kind: "ready", stats, rows, count: stats.matches });
      },
      () => {
        if (active) setState({ kind: "error" });
      },
    );
    return () => {
      active = false;
    };
  }, [client, session, offset, refresh]);

  return (
    <section className={styles.history} aria-labelledby="match-history-title">
      <div className={styles.heading}>
        <h3 id="match-history-title">Match history</h3>
        <Button
          variant="secondary"
          onClick={() => {
            setOffset(0);
            setRefresh((n) => n + 1);
          }}
        >
          Refresh
        </Button>
      </div>
      {state.kind === "loading" ? (
        <p role="status">Loading match history…</p>
      ) : state.kind === "error" ? (
        <p role="alert">Match history is unavailable. Try refreshing.</p>
      ) : (
        <>
          <dl className={styles.stats}>
            <div>
              <dt>Played</dt>
              <dd>{state.stats.matches}</dd>
            </div>
            <div>
              <dt>Wins</dt>
              <dd>{state.stats.wins}</dd>
            </div>
            <div>
              <dt>Losses</dt>
              <dd>{state.stats.losses}</dd>
            </div>
            <div>
              <dt>Ties</dt>
              <dd>{state.stats.ties}</dd>
            </div>
            <div>
              <dt>Points</dt>
              <dd>{state.stats.points}</dd>
            </div>
          </dl>
          {state.rows.length === 0 ? (
            <p>No saved matches yet.</p>
          ) : (
            <ul className={styles.results}>
              {state.rows.map((row) => (
                <li key={row.match_id}>
                  <div>
                    <strong>{row.mode === "matgo" ? "Matgo" : "Go-Stop"}</strong>
                    <span>
                      {new Date(row.ended_at).toLocaleDateString()} · {row.rounds_completed} rounds
                      · {row.termination === "forfeited" ? "Forfeit" : "Completed"}
                    </span>
                  </div>
                  <div data-outcome={row.outcome}>
                    <strong>
                      {row.outcome === "win" ? "Win" : row.outcome === "loss" ? "Loss" : "Tie"}
                    </strong>
                    <span>
                      {row.points > 0 ? "+" : ""}
                      {row.points} pts
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {state.count > 10 && (
            <div className={styles.heading}>
              <Button
                variant="secondary"
                disabled={offset === 0}
                onClick={() => setOffset((n) => Math.max(0, n - 10))}
              >
                Previous
              </Button>
              <span>
                {offset + 1}–{Math.min(offset + 10, state.count)} of {state.count}
              </span>
              <Button
                variant="secondary"
                disabled={offset + 10 >= state.count}
                onClick={() => setOffset((n) => n + 10)}
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
