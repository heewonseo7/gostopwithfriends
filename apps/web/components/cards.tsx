import type { CSSProperties } from "react";
import { fanPosition } from "../lib/table-layout.ts";
import { useId } from "react";
import { getCard, isCardId } from "../../../packages/engine/src/cards.ts";
import { CardArtwork } from "./artwork.tsx";

export function cardName(id: string) {
  return isCardId(id) ? getCard(id).name : id;
}

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const categoryNames = { gwang: "Bright", yeol: "Animal", tti: "Ribbon", pi: "Plain" };

function CardFace({
  id,
  cupAsPi = false,
  descriptionId,
}: {
  id: string;
  cupAsPi?: boolean;
  descriptionId?: string;
}) {
  const card = isCardId(id) ? getCard(id) : null;
  const allocatedCup = cupAsPi && card?.tags.includes("cup");
  const piUnits = allocatedCup ? (card?.alternatePiValue ?? 0) : (card?.piValue ?? 0);
  return (
    <>
      <CardArtwork id={id} label={cardName(id)} />
      <span className="card-meta" id={descriptionId}>
        <small>{card?.month ? months[card.month - 1] : card ? "Bonus" : "Unknown"}</small>
        <small>
          {piUnits > 0
            ? `pi · ${piUnits}${allocatedCup ? " (cup)" : ""}`
            : card
              ? categoryNames[card.category]
              : id}
        </small>
      </span>
    </>
  );
}

export function CardTile({
  id,
  testId,
  onSelect,
  selected = false,
  target = false,
  cupAsPi = false,
  suggested = false,
  arrived = false,
  arrivalAnimation = false,
  position,
}: {
  position?: CSSProperties | undefined;
  id: string;
  testId?: string | undefined;
  onSelect?: ((id: string, keyboard: boolean) => void) | undefined;
  selected?: boolean;
  target?: boolean;
  cupAsPi?: boolean;
  suggested?: boolean;
  arrived?: boolean;
  arrivalAnimation?: boolean;
}) {
  const descriptionId = useId();
  const classes = [
    "card-tile",
    onSelect && "card-interactive",
    onSelect && selected && "card-selected",
    onSelect && target && "card-target",
    suggested && "card-match",
    arrived && "card-arrival",
    arrived && arrivalAnimation && "card-arrival-animate",
  ]
    .filter(Boolean)
    .join(" ");
  const shared = {
    className: classes,
    style: position,
    title: cardName(id),
    "data-testid": testId,
    "data-card-id": id,
    "data-arrival": arrived ? "true" : undefined,
  };

  return onSelect ? (
    <button
      type="button"
      {...shared}
      aria-label={`${target ? "Capture" : "Select"} ${cardName(id)}`}
      aria-pressed={target ? undefined : selected}
      aria-describedby={descriptionId}
      onClick={(event) => onSelect(id, event.detail === 0)}
    >
      <CardFace id={id} cupAsPi={cupAsPi} descriptionId={descriptionId} />
      {target && <span className="card-choice">Capture</span>}
      {selected && !target && <span className="card-choice selected-label">Selected</span>}
    </button>
  ) : (
    <div {...shared}>
      <CardFace id={id} cupAsPi={cupAsPi} />
    </div>
  );
}

export function Cards({
  ids,
  testId,
  interactive,
  selected,
  onSelect,
  target = false,
  cupAsPi = false,
  arrivals,
  suggested,
  arrivalAnimation = false,
}: {
  ids: readonly string[];
  testId?: string;
  interactive?: ReadonlySet<string>;
  selected?: string | null;
  onSelect?: (id: string, keyboard: boolean) => void;
  target?: boolean;
  cupAsPi?: boolean;
  arrivals?: ReadonlySet<string>;
  suggested?: ReadonlySet<string>;
  arrivalAnimation?: boolean;
}) {
  return (
    <div className="cards">
      {ids.length === 0 ? (
        <span className="muted">None</span>
      ) : (
        ids.map((id, index) => (
          <CardTile
            key={id}
            position={
              testId === "own-card" ? (fanPosition(index, ids.length) as CSSProperties) : undefined
            }
            id={id}
            testId={testId}
            onSelect={interactive?.has(id) ? onSelect : undefined}
            selected={selected === id}
            target={target}
            cupAsPi={cupAsPi}
            suggested={suggested?.has(id) ?? false}
            arrived={arrivals?.has(id) ?? false}
            arrivalAnimation={arrivalAnimation}
          />
        ))
      )}
    </div>
  );
}
