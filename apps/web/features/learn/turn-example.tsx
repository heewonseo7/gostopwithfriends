"use client";

import { useEffect, useState } from "react";
import { getCard } from "../../../../packages/engine/src/cards.ts";
import { CardArtwork, HwatuArtwork } from "../../components/artwork.tsx";
import { Button } from "../../components/ui/button.tsx";
import { turnExample, turnStages } from "./rulebook-data.ts";
import styles from "./turn-example.module.css";

export function TurnExample() {
  const [stage, setStage] = useState(0);
  const [playing, setPlaying] = useState(false);
  const last = turnStages.length - 1;
  const finished = stage === last;

  useEffect(() => {
    if (!playing || finished) return;
    const timeout = window.setTimeout(() => {
      setStage(stage + 1);
      if (stage + 1 === last) setPlaying(false);
    }, 2200);
    return () => window.clearTimeout(timeout);
  }, [stage, playing, finished, last]);

  function move(next: number) {
    setPlaying(false);
    setStage(Math.max(0, Math.min(last, next)));
  }

  return (
    <div className={styles.example} data-testid="turn-example" data-stage={stage}>
      <div className={styles.board} aria-hidden="true">
        <div className={styles.zoneLabels}>
          <span>Your hand / stock</span>
          <span>Shared field</span>
          <span>Your captures</span>
        </div>
        <div className={styles.cards}>
          {turnExample.map((card) => (
            <div
              key={card.id}
              className={styles.piece}
              data-position={card.positions[stage]}
              data-card-id={card.id}
            >
              {card.role === "stock" && stage < 2 ? (
                <HwatuArtwork side="back" />
              ) : (
                <CardArtwork id={card.id} label={getCard(card.id).name} />
              )}
            </div>
          ))}
        </div>
      </div>
      <div className={styles.explanation} aria-live="polite" aria-atomic="true">
        <div className={styles.stepNumber}>
          {stage + 1} / {turnStages.length}
        </div>
        <div>
          <h3>{turnStages[stage]!.title}</h3>
          <p>{turnStages[stage]!.description}</p>
        </div>
      </div>
      <div className={styles.controls}>
        <Button variant="secondary" onClick={() => move(stage - 1)} disabled={stage === 0}>
          Previous
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            if (playing) setPlaying(false);
            else {
              if (finished) setStage(0);
              setPlaying(true);
            }
          }}
        >
          {playing ? "Pause" : finished ? "Replay example" : "Play example"}
        </Button>
        <Button onClick={() => move(finished ? 0 : stage + 1)}>
          {finished ? "Start over" : "Next step"}
        </Button>
      </div>
      <p className={styles.note}>Only the four cards involved in this example are shown.</p>
    </div>
  );
}
