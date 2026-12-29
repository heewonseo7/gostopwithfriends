"use client";

import { useRoomSeats } from "../hooks/use-room-seats.ts";
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { RoundAction } from "../../../packages/engine/src/round.ts";
import type { RoomSnapshot } from "../../../packages/protocol/src/index.ts";
import {
  boardControls,
  boardInteractionKey,
  boardLocked,
  cardFocusIndex,
  isHeldActivation,
} from "../lib/board-controls.ts";
import { Cards, cardName } from "./cards.tsx";
import { getCard } from "../../../packages/engine/src/cards.ts";
import { layOutField, type MonthPile } from "../lib/table-layout.ts";
import { CardBack, TableArt } from "./artwork.tsx";

function actionLabel(action: RoundAction): string {
  switch (action.type) {
    case "play_card":
      return `Play ${cardName(action.card)}`;
    case "choose_match":
      return `Capture ${cardName(action.target)}`;
    case "claim_bonus":
      return `Claim ${cardName(action.card)}`;
    case "shake":
      return `Shake with ${cardName(action.card)}`;
    case "bomb":
      return `Bomb month ${action.month}`;
    case "draw_only":
      return "Draw only";
    case "go":
      return "Go";
    case "stop":
      return "Stop";
  }
}

// Keep the action bar compact, with the card identity available to screen readers.
function shortLabel(action: RoundAction): string {
  switch (action.type) {
    case "play_card":
      return "Play card";
    case "claim_bonus":
      return "Claim bonus";
    case "shake":
      return "Shake";
    default:
      return actionLabel(action);
  }
}

type BoardProps = {
  room: RoomSnapshot;
  busy: boolean;
  onAction: (action: RoundAction) => boolean;
  tableArrivals?: ReadonlySet<string>;
  handHeader?: ReactNode;
  tableNotice?: ReactNode;
};

export function CardInteraction(props: BoardProps) {
  const { room, busy } = props;
  const heading = useRef<HTMLHeadingElement>(null);
  const region = useRef<HTMLElement>(null);
  const hadFocus = useRef(false);
  const headingId = useId();
  const key = boardInteractionKey(room, busy);
  const deal = JSON.stringify([room.roomId, room.view?.roundNumber]);
  const previous = useRef<{ deal: string; field: MonthPile[] } | null>(null);
  const field = layOutField(
    room.view?.round.table ?? [],
    previous.current?.deal === deal ? previous.current.field : [],
  );
  useLayoutEffect(() => {
    previous.current = { deal, field };
  }, [deal, field]);
  useEffect(() => {
    const clearOutside = (event: Event) => {
      if (event.target instanceof Node && !region.current?.contains(event.target)) {
        hadFocus.current = false;
      }
    };
    document.addEventListener("pointerdown", clearOutside);
    document.addEventListener("focusin", clearOutside);
    return () => {
      document.removeEventListener("pointerdown", clearOutside);
      document.removeEventListener("focusin", clearOutside);
    };
  }, []);
  useLayoutEffect(() => {
    // A server revision can remove a focused option. Restore focus only if it
    // was in the board and the document otherwise lost its focused element.
    if (hadFocus.current && document.activeElement === document.body && document.hasFocus()) {
      heading.current?.focus({ preventScroll: true });
    }
  }, [key]);
  return (
    <section
      className="board-region"
      aria-labelledby={headingId}
      ref={region}
      onFocusCapture={() => {
        hadFocus.current = true;
      }}
      onBlurCapture={(event) => {
        if (event.relatedTarget && !region.current?.contains(event.relatedTarget)) {
          hadFocus.current = false;
        }
      }}
    >
      <h3 id={headingId} ref={heading} tabIndex={-1}>
        Game board
      </h3>
      <BoardControls
        interactionKey={key}
        field={field}
        {...props}
        focusBoard={() => heading.current?.focus({ preventScroll: true })}
      />
    </section>
  );
}

function BoardControls({
  interactionKey,
  room,
  busy,
  onAction,
  tableArrivals,
  handHeader,
  tableNotice,
  field,
  focusBoard,
}: BoardProps & { interactionKey: string; field: MonthPile[]; focusBoard: () => void }) {
  // Invalidate just the selection. Remounting the whole field on a pending
  // request would restart the previous move's stamp and portrait reaction.
  const [selection, setSelection] = useState<{ key: string; card: string } | null>(null);
  const illustrated = useContext(TableArt);
  const [preview, setPreview] = useState<{ key: string; card: string } | null>(null);
  function previewCard(target: EventTarget | null) {
    if (!illustrated) return;
    const card =
      target instanceof Element
        ? target.closest<HTMLButtonElement>('button[data-testid="own-card"]')?.dataset.cardId
        : null;
    setPreview(card ? { key: interactionKey, card } : null);
  }
  const selected = selection?.key === interactionKey ? selection.card : null;
  if (selection && selection.key !== interactionKey) setSelection(null);
  const { selectable, tableActions, selectedActions, globalActions } = boardControls(
    room,
    busy,
    selected,
  );
  const board = useRef<HTMLDivElement>(null);
  const focusNext = useRef(false);
  const promptId = useId();
  useLayoutEffect(() => {
    if (!focusNext.current) return;
    focusNext.current = false;
    const target = board.current?.querySelector<HTMLButtonElement>("button.card-target");
    const action = board.current?.querySelector<HTMLButtonElement>('[data-testid="legal-action"]');
    (target ?? action)?.focus();
  }, [selected]);
  const { nameFor } = useRoomSeats(room);
  const view = room.view;
  if (!view) return null;
  const locked = boardLocked(room, busy);
  const pendingCard = view.round.pending?.card;
  const isChoosing = tableActions.size > 0;
  // These are visual hints only. All clickable targets still come from legalActions.
  const highlighted = new Set<string>();
  if (selected && selectedActions.some((a) => a.type === "play_card"))
    for (const card of view.round.table)
      if (getCard(card).month === getCard(selected).month) highlighted.add(card);
  const hint =
    preview?.key === interactionKey && !selected && selectable.has(preview.card)
      ? preview.card
      : null;
  const hintMonth = hint ? getCard(hint).month : null;
  const byMonth = (a: string, b: string) => getCard(a).month - getCard(b).month;
  const submit = (action: RoundAction) => {
    if (!locked && onAction(action)) {
      focusBoard();
      setSelection(null);
    }
  };
  let prompt: string;
  if (room.phase !== "playing") prompt = "Round complete.";
  else if (locked) prompt = "Actions paused. Waiting for the server.";
  else if (pendingCard && isChoosing) prompt = `Choose a match for ${cardName(pendingCard)}.`;
  else if (selected && isChoosing) prompt = `Choose a match for ${cardName(selected)}.`;
  else if (selected && highlighted.size)
    prompt =
      highlighted.size === 3
        ? "This card takes the whole stack."
        : illustrated
          ? "You found a pair."
          : `Match with ${cardName([...highlighted][0]!)}.`;
  else if (selected)
    prompt = selectedActions.some((a) => a.type === "claim_bonus")
      ? "Claim the bonus and draw a replacement."
      : "No match yet. The draw could pair it.";
  else if (selectable.size)
    prompt = illustrated ? "Pick a card to play." : "Select a card from your hand.";
  else if (globalActions.some((action) => action.type === "stop"))
    prompt = globalActions.some((action) => action.type === "go")
      ? "Choose Go or Stop."
      : "The deck is empty. Call Stop to score.";
  else if (globalActions.length) prompt = "Choose an available action.";
  else
    prompt = room.botPlayers?.includes(view.round.currentPlayer)
      ? `${nameFor(view.round.currentPlayer).split(" · ")[0]} is thinking…`
      : view.round.currentPlayer
        ? `Waiting for ${nameFor(view.round.currentPlayer)}.`
        : "Waiting for another player.";

  const cancel = () => {
    if (!selected || locked) return;
    const handCard = Array.from(
      board.current?.querySelectorAll<HTMLButtonElement>('button[data-testid="own-card"]') ?? [],
    ).find((button) => button.dataset.cardId === selected);
    setSelection(null);
    handCard?.focus();
  };
  const actionButton = (action: RoundAction) => (
    <button
      type="button"
      key={JSON.stringify(action)}
      data-testid="legal-action"
      data-move={action.type}
      aria-label={
        illustrated && "card" in action
          ? shortLabel(action) + " · " + cardName(action.card)
          : undefined
      }
      onClick={() => submit(action)}
    >
      {illustrated ? shortLabel(action) : actionLabel(action)}
    </button>
  );

  return (
    <div
      className="card-interaction"
      ref={board}
      onKeyDown={(event) => {
        if (isHeldActivation(event)) {
          event.preventDefault();
          return;
        }
        if (event.key === "Escape" && selected && !locked) {
          event.preventDefault();
          cancel();
          return;
        }
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const card = event.target;
        if (!(card instanceof HTMLButtonElement) || !card.matches(".card-interactive")) return;
        const cards = Array.from(
          card.closest(".cards")?.querySelectorAll<HTMLButtonElement>("button.card-interactive") ??
            [],
        );
        const next = cardFocusIndex(event.key, cards.indexOf(card), cards.length);
        if (next !== null) {
          event.preventDefault();
          cards[next]?.focus();
        }
      }}
    >
      <section className="play-surface" aria-label="Table cards" aria-describedby={promptId}>
        <div className="room-heading table-stock">
          <h4>Shared field</h4>
          {tableNotice}
          <span className="stock-display">
            {view.round.deckCount > 0 && <CardBack />}
            <span className="stock-count">{view.round.deckCount} left</span>
          </span>
        </div>
        {pendingCard && (
          <div className="pending-card">
            <h5>Drawn</h5>
            <Cards ids={[pendingCard]} testId="pending-card" />
          </div>
        )}
        <div className="field-piles" data-wide={field.some((pile) => pile.slot >= 8)}>
          {field.map(({ month, cards, slot }) => (
            <div
              key={month}
              data-preview={hintMonth === month || undefined}
              className="field-pile"
              data-slot={slot}
              data-size={cards.length}
            >
              <Cards
                ids={cards}
                suggested={highlighted}
                testId="table-card"
                arrivals={tableArrivals ?? new Set()}
                interactive={new Set(tableActions.keys())}
                target
                onSelect={(id) => {
                  const action = tableActions.get(id);
                  if (action) submit(action);
                }}
              />
            </div>
          ))}
        </div>
      </section>
      <section
        className="hand-area"
        aria-label="Your hand"
        aria-describedby={promptId}
        onPointerOver={(event) => {
          if (event.pointerType === "mouse") previewCard(event.target);
        }}
        onPointerLeave={() => setPreview(null)}
        onFocus={(event) => previewCard(event.target)}
        onBlur={() => setPreview(null)}
      >
        {handHeader}
        <h4>Your hand</h4>
        {view.round.hand.length > 0 && (
          <Cards
            ids={[...view.round.hand].sort(byMonth)}
            testId="own-card"
            interactive={selectable}
            selected={selected}
            onSelect={(id, keyboard) => {
              focusNext.current = keyboard && selected !== id;
              setSelection(selected === id ? null : { key: interactionKey, card: id });
            }}
          />
        )}
      </section>
      <div
        className="turn-strip"
        data-call={globalActions.some((a) => a.type === "stop") || undefined}
        data-ready={!!selectable.size || undefined}
      >
        <p
          className="board-prompt"
          id={promptId}
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          {prompt}
        </p>

        <div className="turn-controls">
          {(selectedActions.length > 0 || globalActions.length > 0 || (selected && !locked)) && (
            <div className="decision-area">
              <div className="actions">
                {selectedActions.map(actionButton)}
                {globalActions.map(actionButton)}
                {selected && !locked && (
                  <button type="button" className="secondary" onClick={cancel}>
                    Cancel
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
