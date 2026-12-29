import type { TurnFeedback } from "../../lib/turn-feedback.ts";
import { tableMoment } from "../../lib/table-moments.ts";
import styles from "./moments.module.css";

export function TableMoment({ event }: { event: TurnFeedback | null }) {
  const move = tableMoment(event);
  if (!event || !move) return null;
  return (
    <span
      key={event.id}
      className={styles.burst}
      data-testid="table-event"
      data-move={move.kind}
      aria-hidden="true"
    >
      <span className={styles.petals}>
        {Array.from({ length: 8 }, (_, i) => (
          <i key={i} style={{ transform: "rotate(" + i * 45 + "deg)" }} />
        ))}
      </span>
      <span className={styles.ribbon}>
        <b lang="ko">{move.korean}</b>
        <strong>{move.name}</strong>
      </span>
    </span>
  );
}
