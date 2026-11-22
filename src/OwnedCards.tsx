// The pause screen's Cards tab: the cards you have this run (progress.ts ownedCards), grouped
// like the card index: each skill with its rank, then the upgrades you took for it side by side
// (wrapping); skills set aside; the fleet bonuses you took.

import type { Game, HudInfo } from './game/Game';
import { CardView } from './CardView';

export function OwnedCards({ hud, game }: { hud: HudInfo; game: Game | null }) {
  const sections = hud.ownedCards ?? [];
  if (!sections.length) return <div className="note owned-empty">No cards yet: level up to choose your first skill.</div>;
  return (
    <div className="card-index owned-cards">
      {sections.map((s) => (
        <section key={s.section}>
          <h2>{s.section}</h2>
          <div className="card-families">
            {s.families.map((f) => (
              <div key={f.title} className={'card-family' + (f.groups.length > 1 ? ' has-upgrades' : '')}>
                {f.groups.map((g) => (
                  <div key={g.title} className="card-group">
                    <div className="group-title">{g.title}</div>
                    <div className="owned-row">
                      {g.cards.map((c, i) => (
                        <CardView key={i} card={c} game={game} outline />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
