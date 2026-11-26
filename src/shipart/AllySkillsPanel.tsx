// ShipArt → Allies: the Skills section of an ally ship (right panel, under Guns). Skills it uses in a
// fight, like an elite does (skills.ts updateEliteSkills): at full strength, with normal cooldowns,
// scaled by its tier and power multiplier. "Apply to player fleet": its friendly effects cover your
// fleet too (Shield's bubble, Cloaking); for skills that only hurt enemies it changes nothing.
// Saved with the ship in rescues.json.

import { SKILLS, type SkillId } from '../game/config';
import { allySkillIds } from '../game/skills';
import type { AllyShipSkill } from '../game/rescues';

/** Skills whose effect reaches friendly ships (so "Apply to player fleet" does something). */
const SHAREABLE = new Set<SkillId>(['shield', 'cloak']);

export function AllySkillsPanel({
  skills,
  open,
  onOpen,
  onChange,
}: {
  skills: AllyShipSkill[];
  open: boolean;
  onOpen: (open: boolean) => void;
  onChange: (fn: (list: AllyShipSkill[]) => AllyShipSkill[]) => void;
}) {
  const choices = allySkillIds().filter((id) => !skills.some((k) => k.id === id));
  return (
    <>
      <button className="sa-rollout sa-section-fold" onClick={() => onOpen(!open)}>
        {open ? '▾' : '▸'} Skills <span className="sa-note">{skills.length || ''}</span>
      </button>
      {open && (
        <div className="sa-ally-skills">
          <div className="sa-note">Skills this ship uses in a fight, like an elite does: at full strength with their normal cooldowns, growing with its tier and power multiplier.</div>
          {skills.map((k, i) => (
            <div key={k.id} className="sa-ally-skill">
              <div className="sa-row">
                <b>{SKILLS[k.id]?.name ?? k.id}</b>
                <span className="sa-note">{SKILLS[k.id]?.side === 'right' ? 'defence' : 'weapon'}</span>
                <button className="sa-small" title="Remove this skill" onClick={() => onChange((list) => list.filter((_, j) => j !== i))}>
                  ✕
                </button>
              </div>
              <label
                className="sa-row"
                title="Its friendly effects also cover your fleet (Shield: your ships near it get the bubble too; Cloaking: your fleet is hidden too). Unchecked: only its own fleet benefits. For a skill that only hurts enemies (an attack), this does nothing."
              >
                <input type="checkbox" checked={!!k.player} onChange={(e) => onChange((list) => list.map((x, j) => (j === i ? { ...x, player: e.target.checked || undefined } : x)))} /> Apply to player fleet
                {!SHAREABLE.has(k.id) && <span className="sa-note"> (does nothing for this skill)</span>}
              </label>
            </div>
          ))}
          {!skills.length && <div className="sa-note">No skills: it only uses its guns.</div>}
          <label className="sa-row">
            <select
              value=""
              onChange={(e) => {
                const id = e.target.value as SkillId;
                if (id) onChange((list) => [...list, { id }]);
              }}
            >
              <option value="">+ Add a skill…</option>
              {choices.map((id) => (
                <option key={id} value={id}>
                  {SKILLS[id].name} ({SKILLS[id].side === 'right' ? 'defence' : 'weapon'})
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </>
  );
}
