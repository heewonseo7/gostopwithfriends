import { useId } from "react";
import { getCard, isCardId } from "../../../packages/engine/src/cards.ts";
import { CardArtwork } from "./artwork.tsx";

export function cardName(id: string) {
  return isCardId(id) ? getCard(id).name : id;
}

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
        <small>{card?.month ? `Month ${card.month}` : card ? "Bonus" : "Unknown"}</small>
        <small>
          {piUnits > 0 ? `pi · ${piUnits}${allocatedCup ? " (cup)" : ""}` : (card?.category ?? id)}
        </small>
      </span>
    </>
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
  arrivalAnimation?: boolean;
}) {
  const groupId = useId();
  return (
    <div className="cards">
      {ids.length === 0 ? (
        <span className="muted">None</span>
      ) : (
        ids.map((id) => {
          const enabled = interactive?.has(id) && onSelect;
          const isSelected = selected === id;
          const descriptionId = `${groupId}-${id}`;
          const arrived = arrivals?.has(id);
          const arrivalClass = arrived
            ? ` card-arrival${arrivalAnimation ? " card-arrival-animate" : ""}`
            : "";
          return enabled ? (
            <button
              type="button"
              className={`card-tile card-interactive${isSelected ? " card-selected" : ""}${target ? " card-target" : ""}${arrivalClass}`}
              key={id}
              data-testid={testId}
              data-card-id={id}
              data-arrival={arrived ? "true" : undefined}
              aria-label={`${target ? "Capture" : "Select"} ${cardName(id)}`}
              aria-pressed={target ? undefined : isSelected}
              aria-describedby={descriptionId}
              onClick={(event) => onSelect(id, event.detail === 0)}
            >
              <CardFace id={id} cupAsPi={cupAsPi} descriptionId={descriptionId} />
              {target && <span className="card-choice">Capture</span>}
              {isSelected && !target && (
                <span className="card-choice selected-label">Selected</span>
              )}
            </button>
          ) : (
            <div
              className={`card-tile${arrivalClass}`}
              key={id}
              data-testid={testId}
              data-card-id={id}
              data-arrival={arrived ? "true" : undefined}
            >
              <CardFace id={id} cupAsPi={cupAsPi} />
            </div>
          );
        })
      )}
    </div>
  );
}
