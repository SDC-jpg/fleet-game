// The level-up screen (2026-11-22, the user's design). Your held cards (up to CONFIG.cards.capacity,
// empty places as grey outlines) are shown above the cards on offer, with a discard pile beside
// them. You take one offered card per level-up (or Skip):
// - click it (or 1–3, then Enter) to take it into a free place;
// - drag it onto one of your cards (or 1–3, then that card's key 1–9/0) to replace that card,
//   which goes to the discard pile; dragging it onto the discard pile takes nothing (like Skip);
// - make room first: right-click, double-tap or drag one of your cards to the discard pile
//   (or D, then its key). Discarded cards are destroyed, their effect gone.

import { useEffect, useRef, useState } from 'react';
import type { Game, HudInfo } from './game/Game';
import { CardView } from './CardView';

/** One sprite from the manifest, drawn crisply into a small canvas. */
export function SpriteIcon({ game, name, size }: { game: Game | null; name: string; size: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current) game?.drawIcon(canvas.current, name);
  }, [game, name]);
  return <canvas ref={canvas} width={size} height={size} className="sprite-icon" style={{ width: size, height: size }} />;
}

/** A held place's key: 1–9, then 0 for the tenth. */
const slotKey = (i: number) => String((i + 1) % 10);
/** A finger or mouse must move this far (CSS pixels) before a press becomes a drag. */
const DRAG_FROM = 6;
const DOUBLE_TAP_MS = 350;

type Drag = { from: 'offer' | 'held'; index: number; x0: number; y0: number; x: number; y: number; started: boolean; touch: boolean };

export function CardScreen({ hud, game }: { hud: HudInfo; game: Game | null }) {
  /** An offered card chosen by keyboard (or clicked while your cards are full), or null. */
  const [chosen, setChosen] = useState<number | null>(null);
  /** D pressed with nothing chosen: the next key 1–0 discards that held card. */
  const [discarding, setDiscarding] = useState(false);
  const [note, setNote] = useState('');
  const [drag, setDrag] = useState<Drag | null>(null);
  const lastTap = useRef({ index: -1, at: 0 });
  const cards = hud.cards;
  // (Defaults: a page hot-updated during development can briefly get these from an older game.)
  const held = hud.held ?? [];
  const capacity = hud.capacity ?? 10;
  const canTake = hud.canTake ?? [];

  // A new set of cards: nothing chosen.
  const offerKey = cards?.map((c) => c.title + c.text).join('|');
  useEffect(() => {
    setChosen(null);
    setDiscarding(false);
    setNote('');
  }, [offerKey]);

  const take = (i: number, slot?: number) => {
    if (!game) return;
    // A free place was asked for: take it anywhere free.
    const into = slot !== undefined && slot < held.length ? slot : undefined;
    if (game.takeCard(i, into)) return;
    setChosen(i);
    setNote('Your cards are full: drag this card onto one of yours to replace it (or press that card\'s key), or discard one first.');
  };
  const discard = (i: number) => {
    game?.discardHeld(i);
    setDiscarding(false);
    setNote('');
  };

  // Keys: 1–3 choose an offered card; then Enter takes it, 1–9/0 puts it on that card, D discards it (takes nothing).
  // With nothing chosen, D then 1–9/0 discards that held card. Esc cancels (instead of pausing).
  useEffect(() => {
    if (!cards) return;
    const onKey = (e: KeyboardEvent) => {
      const digit = /^Digit(\d)$/.exec(e.code)?.[1];
      const slot = digit === undefined ? -1 : digit === '0' ? 9 : Number(digit) - 1;
      let used = true;
      if (e.code === 'Escape' && (chosen !== null || discarding)) {
        setChosen(null);
        setDiscarding(false);
        setNote('');
      } else if (discarding) {
        if (slot >= 0 && slot < held.length) discard(slot);
        else if (e.code === 'KeyD') setDiscarding(false);
        else used = false;
      } else if (chosen !== null) {
        if (e.code === 'Enter') take(chosen);
        else if (slot >= 0 && slot < Math.max(held.length, capacity)) take(chosen, slot);
        else if (e.code === 'KeyD') game?.skipCards();
        else used = false;
      } else if (slot >= 0 && slot < cards.length) {
        setChosen(slot);
        setNote('');
      } else if (e.code === 'KeyD' && held.length > 0) setDiscarding(true);
      else used = false;
      if (used) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    // On the document, before the game's own key listener on the window.
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  // Dragging: an offered card onto one of yours or the discard pile; one of yours onto the discard pile.
  useEffect(() => {
    if (!drag) return;
    const onMove = (e: PointerEvent) =>
      setDrag((d) => (d ? { ...d, x: e.clientX, y: e.clientY, started: d.started || Math.hypot(e.clientX - d.x0, e.clientY - d.y0) >= DRAG_FROM } : d));
    const onUp = (e: PointerEvent) => {
      const d = drag;
      setDrag(null);
      if (!d.started) {
        // A click or tap: take an offered card; double-tap one of yours to discard it.
        if (d.from === 'offer') take(d.index);
        else if (d.touch) {
          const now = performance.now();
          if (lastTap.current.index === d.index && now - lastTap.current.at < DOUBLE_TAP_MS) discard(d.index);
          else lastTap.current = { index: d.index, at: now };
        }
        return;
      }
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const onDiscard = !!el?.closest('[data-discard]');
      const slotEl = el?.closest('[data-held-slot]');
      if (d.from === 'held') {
        if (onDiscard) discard(d.index);
      } else if (onDiscard) game?.skipCards();
      else if (slotEl) take(d.index, Number(slotEl.getAttribute('data-held-slot')));
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  });

  if (!cards) return null;
  const press = (from: Drag['from'], index: number) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    setDrag({ from, index, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, started: false, touch: e.pointerType !== 'mouse' });
  };
  const places = Math.max(capacity, held.length);
  const dragged = drag?.started ? (drag.from === 'offer' ? cards[drag.index] : held[drag.index]) : null;
  // Which keys are live now: the offered cards' (1–3), or your cards' (1–9/0).
  const slotKeysLive = chosen !== null || discarding;

  return (
    <div className={'card-screen' + (drag?.started ? ' dragging' : '')}>
      <h1>Level {hud.level}!</h1>
      <div className="hint card-help">
        Take one card: click it (or 1–3, Enter). Full? Drag it onto one of your cards to replace it, or discard one of yours first: right-click, double-tap or drag
        it to Discard (or D, then its number). Skip takes nothing.
      </div>

      {/* Your cards, with empty places, and the discard pile. */}
      <div className="held-row">
        <div className="held-label">
          Your cards {held.length}/{capacity}
        </div>
        <div className="held-cards">
          {Array.from({ length: places }, (_, i) => {
            const c = held[i];
            return (
              <div key={i} className="held-place" data-held-slot={i}>
                {c ? (
                  <div
                    className={'held-card-wrap' + (drag?.started && drag.from === 'held' && drag.index === i ? ' drag-origin' : '')}
                    onPointerDown={press('held', i)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      if (!drag?.touch) discard(i);
                    }}
                  >
                    <CardView card={c} game={game} className={'held-card' + (c.rarity ? '' : ' plain')} outline />
                  </div>
                ) : (
                  <div className="held-empty" />
                )}
                <span className={'held-key' + (slotKeysLive && (c || chosen !== null) ? ' live' : '')}>{slotKey(i)}</span>
              </div>
            );
          })}
          <div className={'discard-pile' + (discarding ? ' armed' : '')} data-discard>
            <svg viewBox="0 0 24 22" className="discard-icon" aria-hidden="true">
              <path d="M12 2 L22.5 20.5 H1.5 Z" />
              <path d="M12 8.5 V14" className="mark" />
              <circle cx="12" cy="17" r="1.2" className="dot" />
            </svg>
            <span className="discard-text">
              <b>Discard</b>
              cards placed here will be destroyed
            </span>
            <span className={'held-key' + (chosen !== null || held.length > 0 ? ' live' : '')}>D</span>
          </div>
        </div>
      </div>

      {(note || discarding) && <div className="card-note">{discarding ? 'Discard which of your cards? Press its number (Esc cancels).' : note}</div>}

      {/* The cards on offer. */}
      <div className="cards">
        {cards.map((c, i) => (
          <div key={i} className="card-slot">
            <div
              className={'offer-wrap' + (chosen === i ? ' chosen' : '') + (canTake[i] ? '' : ' full') + (drag?.started && drag.from === 'offer' && drag.index === i ? ' drag-origin' : '')}
              onPointerDown={press('offer', i)}
            >
              <CardView card={c} game={game} number={i + 1} className={slotKeysLive ? 'keys-off' : ''} />
            </div>
            <button
              className="card-banish"
              disabled={hud.banishes <= 0}
              onClick={(e) => {
                game?.banishCard(i);
                e.currentTarget.blur();
              }}
              title={hud.banishes > 0 ? 'Take this card away for the rest of the run; a new one takes its place' : 'No banishes left this run'}
            >
              ✕ Banish
            </button>
          </div>
        ))}
      </div>
      <div className="card-tools">
        <button
          className="card-reroll"
          disabled={hud.rerolls <= 0}
          onClick={(e) => {
            game?.rerollCards();
            e.currentTarget.blur();
          }}
          title={hud.rerolls > 0 ? 'Deal 3 new cards instead' : 'No rerolls left this run'}
        >
          ⟳ Reroll
        </button>
        <button
          className="card-skip"
          onClick={(e) => {
            game?.skipCards();
            e.currentTarget.blur();
          }}
          title="Take nothing this level-up"
        >
          Skip
        </button>
        <span className="hint">
          Reroll {hud.rerolls} · Banish {hud.banishes} left this run
        </span>
      </div>

      {/* The card being dragged follows the pointer. */}
      {dragged && drag && (
        <div className="card-drag-ghost" style={{ left: drag.x, top: drag.y }}>
          <CardView card={dragged} game={game} className="held-card" outline />
        </div>
      )}
    </div>
  );
}
