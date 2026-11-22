// The level-up screen: a few cards to choose from (click one, or press its number).

import { useEffect, useRef } from 'react';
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

export function CardScreen({ hud, game }: { hud: HudInfo; game: Game | null }) {
  if (!hud.cards) return null;
  const r = hud.replacing;
  return (
    <div className="card-screen">
      <h1>Level {hud.level}!</h1>
      <div className="hint">Choose one (click, or press its number)</div>
      <div className="cards">
        {hud.cards.map((c, i) => (
          <div key={i} className="card-slot">
            <CardView
              card={c}
              game={game}
              number={i + 1}
              className={r ? (r.card === i ? 'replace-pick' : 'replace-other') : ''}
              onPick={() => game?.pickCard(i)}
            />
            {/* Banish (once per run): this card goes, and never comes back this run. */}
            {!r && (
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
            )}
          </div>
        ))}
      </div>
      {!r && (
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
          <span className="hint">
            Reroll {hud.rerolls} · Banish {hud.banishes} left this run
          </span>
        </div>
      )}
      {/* A full weapon or defence slot: picking a new skill asks before replacing yours. */}
      {r && (
        <div className="replace-confirm">
          <div>
            Replace <b>{r.old}</b> (rank {r.rank}) with <b>{r.name}</b>?
          </div>
          <div className="hint">{r.old} keeps its rank and upgrades: pick it again later and it comes back as it is.</div>
          <div className="replace-buttons">
            <button className="replace-yes" onClick={() => game?.pickCard(r.card, true)}>
              Replace <span className="key">Enter</span>
            </button>
            <button onClick={() => game?.cancelReplace()}>
              Keep {r.old} <span className="key">Backspace</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
