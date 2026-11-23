// The level-up screen (2026-11-22, the user's design). Above the cards on offer: your skills in
// their reserved places (weapon, defence, passives) and your enhancements (upgrades and fleet
// bonuses) in CONFIG.cards.capacity places of their own (empty ones as grey outlines), with the
// discard pile beside them. You take one offered card per level-up, or Skip:
// - click it (or 1–3, then Enter) to take it; a new weapon or defence swaps with yours;
// - enhancements full: click it, then one of your enhancements to swap (or drag it onto one, or
//   1–3 then that place's key 1–9/0);
// - right-click, double-tap or drag one of your cards to the discard pile (or D, then its key) to
//   make room. The pile can be taken back from (right-click, double-tap or drag a card out of it)
//   until you take a card or skip: then it's destroyed, effects and all.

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

/** An enhancement place's key: 1–9, then 0 for the tenth. */
const slotKey = (i: number) => String((i + 1) % 10);
/** A finger or mouse must move this far (CSS pixels) before a press becomes a drag. */
const DRAG_FROM = 6;
const DOUBLE_TAP_MS = 350;

/** What's being pressed or dragged: an offered card, one of yours (its index in the held list), or a card on the pile. */
type Source = { from: 'offer' | 'held' | 'pile'; index: number };
type Drag = Source & { x0: number; y0: number; x: number; y: number; started: boolean; touch: boolean };

export function CardScreen({ hud, game }: { hud: HudInfo; game: Game | null }) {
  /** An offered card chosen (keys 1–3, or clicked while your enhancements are full), or null. */
  const [chosen, setChosen] = useState<number | null>(null);
  /** D pressed with nothing chosen: the next key 1–9/0 moves that enhancement to the pile. */
  const [discarding, setDiscarding] = useState(false);
  const [note, setNote] = useState('');
  const [drag, setDrag] = useState<Drag | null>(null);
  const lastTap = useRef({ key: '', at: 0 });
  const cards = hud.cards;
  // (Defaults: a page hot-updated during development can briefly get these from an older game.)
  const skills = hud.heldSkills ?? [];
  const enh = hud.heldEnhancements ?? [];
  const pile = hud.pile ?? [];
  const capacity = hud.capacity ?? 10;
  const limits = hud.slotLimits ?? { left: 1, right: 1, passive: 4 };
  const canTake = hud.canTake ?? [];
  const offerIsEnh = hud.offerIsEnhancement ?? [];

  // A new set of cards: nothing chosen.
  const offerKey = cards?.map((c) => c.title + c.text).join('|');
  useEffect(() => {
    setChosen(null);
    setDiscarding(false);
    setNote('');
  }, [offerKey]);

  const full = 'Your enhancements are full: click (or drag onto) one of yours to swap it out, or move one to Discard first.';
  /** Take offered card i; `held` = the held-list index of an enhancement to swap with. */
  const take = (i: number, held?: number) => {
    if (!game) return;
    if (game.takeCard(i, held)) return;
    setChosen(i);
    setNote(full);
  };
  const toPile = (heldIndex: number) => {
    game?.stageDiscard(heldIndex);
    setDiscarding(false);
    setNote('');
  };
  const fromPile = (pileIndex: number) => {
    if (!game?.restoreDiscard(pileIndex)) setNote('No free place for that card: make room first.');
    else setNote('');
  };
  /** A click (or tap) on one of yours: with an enhancement offer chosen, swap; otherwise nothing (double-tap moves it to the pile). */
  const clickHeld = (heldIndex: number, isEnh: boolean) => {
    if (chosen !== null && isEnh && offerIsEnh[chosen]) take(chosen, heldIndex);
  };

  // Keys: 1–3 choose an offered card; then Enter takes it, 1–9/0 swaps it with that enhancement, D skips.
  // With nothing chosen, D then 1–9/0 moves that enhancement to the pile. Esc cancels (instead of pausing).
  useEffect(() => {
    if (!cards) return;
    const onKey = (e: KeyboardEvent) => {
      const digit = /^Digit(\d)$/.exec(e.code)?.[1];
      const place = digit === undefined ? -1 : digit === '0' ? 9 : Number(digit) - 1;
      let used = true;
      if (e.code === 'Escape' && (chosen !== null || discarding)) {
        setChosen(null);
        setDiscarding(false);
        setNote('');
      } else if (discarding) {
        if (place >= 0 && place < enh.length) toPile(enh[place].index);
        else if (e.code === 'KeyD') setDiscarding(false);
        else used = false;
      } else if (chosen !== null) {
        if (e.code === 'Enter') take(chosen);
        else if (place >= 0 && place < capacity) take(chosen, enh[place]?.index);
        else if (e.code === 'KeyD') game?.skipCards();
        else used = false;
      } else if (place >= 0 && place < cards.length) {
        setChosen(place);
        setNote('');
      } else if (e.code === 'KeyD' && enh.length > 0) setDiscarding(true);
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

  // Pressing and dragging (mouse or finger).
  useEffect(() => {
    if (!drag) return;
    const onMove = (e: PointerEvent) =>
      setDrag((d) => (d ? { ...d, x: e.clientX, y: e.clientY, started: d.started || Math.hypot(e.clientX - d.x0, e.clientY - d.y0) >= DRAG_FROM } : d));
    const onUp = (e: PointerEvent) => {
      const d = drag;
      setDrag(null);
      if (!d.started) {
        // A click or tap. Double-tap: one of yours → the pile; a pile card → back.
        const key = `${d.from}:${d.index}`;
        const now = performance.now();
        const double = d.touch && lastTap.current.key === key && now - lastTap.current.at < DOUBLE_TAP_MS;
        lastTap.current = { key, at: now };
        if (d.from === 'offer') take(d.index);
        else if (d.from === 'held') {
          if (double) toPile(d.index);
          else clickHeld(d.index, enh.some((c) => c.index === d.index));
        } else if (double) fromPile(d.index);
        return;
      }
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const onPile = !!el?.closest('[data-discard]');
      const placeEl = el?.closest('[data-place]');
      if (d.from === 'held') {
        if (onPile) toPile(d.index);
      } else if (d.from === 'pile') {
        if (!onPile && el?.closest('.held-rows')) fromPile(d.index);
      } else if (onPile) game?.skipCards();
      else if (placeEl) {
        const held = placeEl.getAttribute('data-held');
        take(d.index, held === null ? undefined : Number(held));
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  });

  if (!cards) return null;
  const press = (src: Source) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    setDrag({ ...src, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, started: false, touch: e.pointerType !== 'mouse' });
  };
  const dragging = (from: Source['from'], index: number) => !!drag?.started && drag.from === from && drag.index === index;
  const dragged = drag?.started
    ? drag.from === 'offer'
      ? cards[drag.index]
      : drag.from === 'pile'
        ? pile[drag.index]
        : [...skills, ...enh].find((c) => c.index === drag.index)
    : null;
  const swapLive = chosen !== null && offerIsEnh[chosen];
  const keysLive = swapLive || discarding;

  /** One of your cards, small: press to drag, right-click to the pile. */
  const heldCard = (c: HudInfo['heldEnhancements'][number], isEnh: boolean) => (
    <div
      className={'held-card-wrap' + (dragging('held', c.index) ? ' drag-origin' : '') + (swapLive && isEnh ? ' swappable' : '')}
      onPointerDown={press({ from: 'held', index: c.index })}
      onContextMenu={(e) => {
        e.preventDefault();
        if (!drag?.touch) toPile(c.index);
      }}
    >
      <CardView card={c} game={game} className={'held-card' + (c.rarity ? '' : ' plain')} outline />
    </div>
  );
  const sideLabel = { left: 'Weapon', right: 'Defence', passive: 'Passive' } as const;

  return (
    <div className={'card-screen' + (drag?.started ? ' dragging' : '')}>
      <h1>Level {hud.level}!</h1>
      <div className="hint card-help">
        Take one card (click it, or 1–3 then Enter), or Skip. Enhancements full? Click a card, then one of yours to swap. Right-click, double-tap or drag a card of yours
        to Discard to make room; take it back from the pile until you pick. The pile is destroyed when you take a card or skip.
      </div>

      <div className="held-area">
        <div className="held-rows">
          {/* Skills: reserved places by side. */}
          <div className="held-label">Skills</div>
          <div className="held-cards">
            {(['left', 'right', 'passive'] as const).flatMap((side) => {
              const mine = skills.filter((c) => c.side === side);
              return Array.from({ length: Math.max(limits[side], mine.length) }, (_, k) => {
                const c = mine[k];
                return (
                  <div key={`${side}${k}`} className={'held-place skill-place ' + side}>
                    {c ? heldCard(c, false) : <div className="held-empty">{sideLabel[side]}</div>}
                    <span className="place-label">{sideLabel[side]}</span>
                  </div>
                );
              });
            })}
          </div>
          {/* Enhancements: upgrades and fleet bonuses, `capacity` places. */}
          <div className="held-label">
            Enhancements {enh.length}/{capacity}
          </div>
          <div className="held-cards">
            {Array.from({ length: Math.max(capacity, enh.length) }, (_, p) => {
              const c = enh[p];
              return (
                <div key={p} className="held-place" data-place data-held={c ? c.index : undefined}>
                  {c ? heldCard(c, true) : <div className="held-empty" />}
                  <span className={'held-key' + (keysLive && (c || swapLive) ? ' live' : '')}>{slotKey(p)}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* The discard pile: cards wait here (and can be taken back) until you take a card or skip. */}
        <div className={'discard-pile' + (discarding ? ' armed' : '')} data-discard>
          <svg viewBox="0 0 24 22" className="discard-icon" aria-hidden="true">
            <path d="M12 2 L22.5 20.5 H1.5 Z" />
            <path d="M12 8.5 V14" className="mark" />
            <circle cx="12" cy="17" r="1.2" className="dot" />
          </svg>
          <span className="discard-text">
            <b>Discard</b>
            cards placed here will be destroyed when you take a card or skip
          </span>
          <div className="pile-cards">
            {pile.map((c, k) => (
              <div
                key={k}
                className={'pile-card' + (c.restorable ? '' : ' stuck') + (dragging('pile', k) ? ' drag-origin' : '')}
                style={{ zIndex: k }}
                title={c.restorable ? 'Right-click, double-tap or drag back to keep it' : 'No free place for it'}
                onPointerDown={press({ from: 'pile', index: k })}
                onContextMenu={(e) => {
                  e.preventDefault();
                  if (!drag?.touch) fromPile(k);
                }}
              >
                <CardView card={c} game={game} className={'held-card' + (c.rarity ? '' : ' plain')} outline />
              </div>
            ))}
          </div>
          <span className={'held-key' + (chosen !== null || enh.length > 0 ? ' live' : '')}>D</span>
        </div>
      </div>

      {(note || discarding) && <div className="card-note">{discarding ? 'Move which enhancement to Discard? Press its number (Esc cancels).' : note}</div>}

      {/* The cards on offer. */}
      <div className="cards">
        {cards.map((c, i) => (
          <div key={i} className="card-slot">
            <div
              className={'offer-wrap' + (chosen === i ? ' chosen' : '') + (canTake[i] ? '' : ' full') + (dragging('offer', i) ? ' drag-origin' : '')}
              onPointerDown={press({ from: 'offer', index: i })}
            >
              <CardView card={c} game={game} number={i + 1} className={keysLive ? 'keys-off' : ''} />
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
