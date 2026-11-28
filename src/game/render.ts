// Draws the game state. Every picture comes from the asset manifest by name.

import { glitchRandom } from './sensorGlitch';
import type { Assets, Frame, Sprite } from '../engine/assets';
import { seedOf, type PixelRenderer } from '../engine/renderer';
import { hueShifted } from '../engine/hue';
import { clamp } from '../engine/math';
import { SHIP_TYPES, CONFIG } from './config';
import { BEAM_SHOW_TIME, laserLength } from './skills';
import type { Particles } from './particles';
import { ownedSkill, pdcPositions } from './newSkills';
import { DEFAULT_FIN_IMAGE, fileSprite, shadowOf, shipPointToWorld, type ArtLayout, type ArtLayoutsFile, type BossGradient } from './artLayout';
import { gunsOf, shipArtBase } from './guns';
import { tiltStep, controlledShip, drawnAsSymbol, isMergePart, symbolTierMax, type Effect, type GameState, type Ship, type Team } from './world';
import { HALF_SIDE_HEAD_SPRITE, MOUTH_OPEN_HEAD_SPRITE, PIECE_SPRITES, beamOrigin, beamThickness, SIDE_HEAD_SPRITE, finPiece, finRoot, riftOpenness, type LeviathanBody, type LeviathanPiece, type PieceKind } from './leviathan';
import { DEFAULT_VOLUME, snapTilt, tiltedSpot, tiltedSprite } from '../engine/tilt';
import { pieceGone } from './leviathanDeath';
import { introText, riftOpening, type BossIntro } from './leviathanIntro';
import { drawDamage, drawDebrisChips, drawPieceDamage, hullDepth, type DecorTilt } from './shipDamage';
import { shownGradients, tintedSprite, type RowT } from './gradientTint';
import { rescueBlinkOn } from './rescueRun';

/**
 * The art name for a tier: "<base>.t3<suffix>" for tier 3, falling back to
 * smaller tiers, then to plain "<base><suffix>". So "ship.fighter" at tier 2
 * is "ship.fighter.t2", and its wreck is "ship.fighter.t2.wreck".
 */
export function tierSprite(assets: Assets, base: string, tier: number, suffix = '') {
  return tierArt(assets, base, tier, suffix, false).name;
}

/** Detail steps in effect (docs/DETAIL-STEPS.md; set by Game.ts or ShipArt's preview each frame). */
let detailSteps = 0;
export function setDetailSteps(steps: number) {
  detailSteps = steps;
}

/**
 * The art to draw for this tier, and how much to enlarge it. A tier with no art of its
 * own uses the closest smaller tier's, scaled up CONFIG.tiers.sizePerTier per missing
 * tier so it still fits the ship's size. Art with no tier versions at all keeps its size.
 * `detail`: with detail steps, use the art of that many tiers lower (enlarged to the
 * same size, so the renderer draws it at 1 pixel per art pixel, crisp). Ships and
 * wrecks pass false: they use shrunk copies of their own design instead.
 */
export function tierArt(assets: Assets, base: string, tier: number, suffix = '', detail = true) {
  const per = CONFIG.tiers.sizePerTier;
  const from = detail ? Math.max(1, tier - detailSteps) : tier;
  for (let t = from; t >= 2; t--) if (assets.has(`${base}.t${t}${suffix}`)) return { name: `${base}.t${t}${suffix}`, scale: per ** (tier - t) };
  // Only tier-1 art left: scaled to the tier if the art has tier versions at all.
  const tiered = tier > 1 && from < tier && assets.has(`${base}.t2${suffix}`);
  return { name: base + suffix, scale: tiered ? per ** (tier - 1) : 1 };
}

/** Where an effect appears: its own spot, or (tied to a point on an object, e.g. a missile's impact point) that point. */
export function effectSpot(assets: Assets, layouts: ArtLayoutsFile, e: Effect) {
  if (e.at) {
    const at = tierArt(assets, e.at.sprite, e.at.tier);
    const p = layouts.objects[at.name]?.points?.[e.at.point];
    if (p) return shipPointToWorld(p.x * at.scale, p.y * at.scale, e.x, e.y, e.at.angle);
  }
  return { x: e.x, y: e.y };
}

/** A tier's art as a sprite, with its scale (see tierArt). */
function tierSpriteScaled(assets: Assets, base: string, tier: number) {
  const a = tierArt(assets, base, tier);
  return { sprite: assets.get(a.name), scale: a.scale };
}

/** A sprite with its team-colour parts recoloured for `team` (null = in its own colours). */
function teamSprite(assets: Assets, name: string, team: Team | null) {
  if (!team) return assets.get(name);
  const tc = CONFIG.teamColors;
  return assets.getRecolored(name, tc[team], tc);
}

/** Art layouts (art.json) and particles, set up by Game.ts. */
export interface ArtExtras {
  layouts: ArtLayoutsFile;
  particles: Particles;
  /** Particles drawn over the ships (the Leviathan's charge sparks). */
  topParticles?: Particles;
  /** Commander view options and background shifts (see CONFIG.commander); missing = all off. */
  view?: ViewOptions;
}

/** How the commander view and background look this frame (worked out by Game.ts). */
export interface ViewOptions {
  /** Symbol ships show targeting lines / their shots are drawn (Settings). */
  targetLines: boolean;
  shots: boolean;
  /** Blue shift (commander view) and red shift (Time Dilation), 0–1, fading in and out. */
  blue: number;
  red: number;
  /** The long-exposure smear of the stars during Time Dilation: how far back (game pixels). */
  smearX: number;
  smearY: number;
  /** Ships drawn as 3D hulls, banking and pitching (CONFIG.volume; Settings → General). */
  volume: boolean;
}

const NO_TILT = { tilt: undefined, spot: (x: number, y: number) => ({ x, y }) };

/**
 * A ship's 3D tilt for drawing (CONFIG.volume, engine/tilt.ts) and where a point of it (mount,
 * gun) sits on the tilted hull. Flat when switched off, in RotSprite mode, level, or when its
 * tilted picture couldn't be made this frame.
 */
export function shipVolume(r: PixelRenderer, assets: Assets, layouts: ArtLayoutsFile, s: Ship, on: boolean) {
  if (!on || r.rotation === 'rotsprite' || s.leviathan || s.parasite) return NO_TILT;
  const V = CONFIG.volume;
  const step = tiltStep(s.tier);
  if (Math.round(s.bank / step) === 0 && Math.round(s.pitch / step) === 0) return NO_TILT;
  const { name: base } = tierArt(assets, shipArtBase(s), s.tier, '', false);
  const layout = layouts.ships[base];
  const file = layout?.base[s.thrust] ?? layout?.base.idle;
  const flat = assets.get(file ? fileSprite(file) : base);
  const shape = layout?.volume ?? DEFAULT_VOLUME;
  if (tiltedSprite(flat, shape, s.bank, s.pitch, V.light, step) === flat) return NO_TILT;
  const bank = snapTilt(s.bank, step);
  const pitch = snapTilt(s.pitch, step);
  return {
    tilt: { bank: s.bank, pitch: s.pitch, light: V.light, step },
    spot: (x: number, y: number) => tiltedSpot(flat, shape, x, y, bank, pitch),
  };
}

/**
 * The starfield, dimmed and colour-shifted: blue while the commander view is on, red during
 * Time Dilation (its stars smeared like a long exposure).
 */
function drawBackground(r: PixelRenderer, assets: Assets, view: ViewOptions | undefined, intro: BossIntro | null = null) {
  const C = CONFIG.commander;
  const T = CONFIG.timeDilation;
  const blue = view?.blue ?? 0;
  const red = view?.red ?? 0;
  const shift = Math.max(blue, red);
  const dim = 1 - (1 - C.starDim) * shift;
  const smear = red > 0 && view ? T.smearCopies : 0;
  // A black base first, so the colour shifts below tint the stars instead of filling empty space.
  if (shift > 0) r.fillView('#000000', 1);
  for (const [name, parallax] of [['bg.stars-far', 0.3], ['bg.stars-near', 0.6]] as const) {
    // The Leviathan's entrance plays far away, beyond the stars (over the far layer, which is a solid image, under the near stars).
    if (intro && name === 'bg.stars-near') drawIntroLayer(r, assets, intro);
    const sprite = assets.get(name);
    // Smear: fainter copies behind, along your movement.
    for (let i = smear; i >= 1; i--)
      r.drawTiled(sprite, parallax, ((dim * red * 0.6) / smear) * (1 - (i - 1) / smear) * 1.8, view!.smearX * (i / smear), view!.smearY * (i / smear));
    r.drawTiled(sprite, parallax, dim);
  }
  // Colour shift, then a thin haze (red wins while Time Dilation runs).
  if (red > 0) {
    r.fillView(T.redShift, red, 'multiply');
    r.fillView(T.redHaze, T.redHazeAlpha * red);
  } else if (blue > 0) {
    r.fillView(C.blueShift, blue, 'multiply');
    r.fillView(C.blueHaze, C.blueHazeAlpha * blue);
  }
}

/**
 * A ship's symbol for the commander view: "ui.hud.<side>.t<tier>", side = player, enemy,
 * enemy-energy or enemy-explosive (from its art), falling back to a smaller tier's symbol.
 */
function symbolSprite(assets: Assets, artBase: string, tier: number) {
  const side = Object.values(SHIP_TYPES).some((t) => t.sprites.ship === artBase) ? 'player' : artBase.replace(/^ship\./, '');
  for (let t = tier; t > 1; t--) if (assets.has(`ui.hud.${side}.t${t}`)) return assets.get(`ui.hud.${side}.t${t}`);
  return assets.get(`ui.hud.${side}.t1`);
}

/**
 * The Leviathan's entrance on its distant layer (leviathanIntro.ts): lightning, the rift, and its
 * silhouette rushing out. Measured in screen pixels on a 1080-tall screen from the middle of the
 * screen, moving only a little with your fleet.
 */
function drawIntroLayer(r: PixelRenderer, assets: Assets, it: BossIntro) {
  const I = CONFIG.leviathan.intro;
  const { screen, buffer, height } = r.scales;
  const unit = height / 1080;
  const ws = r.worldScale;
  const v = r.view;
  const cx = v.x + v.w / 2;
  const cy = v.y + v.h / 2;
  // Layer pixels → world position now (with the small parallax), and art size → drawSprite scale.
  const shiftX = (cx - it.originX) * screen * I.parallax;
  const shiftY = (cy - it.originY) * screen * I.parallax;
  const at = (lx: number, ly: number) => ({ x: cx + (lx * unit - shiftX) / screen, y: cy + (ly * unit - shiftY) / screen });
  const size = (k: number) => (k * unit) / (buffer * ws);
  const bolt = assets.get('boss.leviathan.lightning');
  for (const b of it.bolts) {
    const p = at(b.x, b.y);
    const fade = 1 - b.age / I.boltLife;
    r.seeded(b).drawSprite(bolt, p.x, p.y, 0, b.frame / Math.max(1, bolt.fps), fade * (Math.random() < 0.2 ? 0.5 : 1), false, size(b.scale), b.flip);
  }
  const open = riftOpening(it);
  if (open > 0) {
    const rift = assets.get('boss.leviathan.rift');
    const p = at(it.riftX, it.riftY);
    // Its frames go from shut to open.
    const frame = Math.min(rift.frames.length - 1, Math.floor(open * rift.frames.length));
    r.drawSprite(rift, p.x, p.y, 0, frame / Math.max(1, rift.fps), Math.min(1, open * 2), false, size(I.riftScale));
  }
  // Its silhouette: pieces that are out of the rift, glowing as they come out, then dark.
  if (it.body) {
    const k = I.silhouetteScale;
    it.body.pieces.forEach((piece, i) => {
      if (it.out[i] < 0) return;
      const art = leviathanPieceArt(assets, it.body!, piece.kind).sprite;
      const p = at(it.riftX + piece.x * k, it.riftY + piece.y * k);
      const s = size(k * piece.scale);
      r.drawAttached(silhouette(art, I.dark), p.x, p.y, piece.angle, 0, 0, Math.PI / 2, it.t, 1, s);
      const glow = 1 - (it.t - it.out[i]) / I.glowFade;
      if (glow > 0) r.drawAttached(silhouette(art, I.glow), p.x, p.y, piece.angle, 0, 0, Math.PI / 2, it.t, glow, s);
    });
  }
}

export function renderGame(state: GameState, r: PixelRenderer, assets: Assets, extras: ArtExtras) {
  drawBackground(r, assets, extras.view, state.bossIntro);
  const view = extras.view;
  const symbolMax = symbolTierMax(state);

  for (const w of state.wrecks) {
    // Blink when about to disappear.
    const blinking = w.life < CONFIG.wreckBlinkTime && Math.floor(w.life * 6) % 2 === 0;
    const alpha = blinking ? 0.35 : 1;
    // A marker under the wreck, kept full size when zoomed out so wrecks stay easy to spot (early waves only).
    if (state.wave < CONFIG.wreckMarkerUntilWave)
    {
      const m = tierSpriteScaled(assets, 'ui.wreck-marker', w.tier);
      r.seeded(w).drawSprite(m.sprite, w.x, w.y, 0, state.time, alpha, true, m.scale);
    }
    // Commander view: small wrecks are grey HUD dots.
    if (w.tier <= symbolMax || w.tier - detailSteps < 1) {
      r.seeded(w).drawSprite(assets.get('ui.hud.wreck'), w.x, w.y, 0, state.time, alpha, true);
      continue;
    }
    // Drawn from its layout (art.json), in its own colours (wrecks aren't team-coloured).
    const { name, scale } = tierArt(assets, SHIP_TYPES[w.type].sprites.ship, w.tier, '.wreck', false);
    drawLayoutArt(r.seeded(w), assets, extras.layouts.objects[name], name, w.x, w.y, w.angle, 'drifting', null, state.time, alpha, true, scale);
  }

  // Loot: a crate glowing in its rarity's colour (blinks before it disappears),
  // or a quality-of-life drop like the Merge Module (never disappears).
  for (const l of state.loot) {
    const blinking = l.life < CONFIG.wreckBlinkTime && Math.floor(l.life * 6) % 2 === 0;
    // Merge Module upgrades (Mk. II–IV) have their own look: ui.loot.merge-module-2 and up.
    const qol = l.qol && (l.level ?? 1) > 1 ? `${l.qol}-${l.level}` : l.qol;
    const sprite = qol ? `ui.loot.${qol}` : `ui.loot.${l.item?.rarity}`;
    r.seeded(l).drawSprite(assets.get(sprite), l.x, l.y, 0, state.time, blinking ? 0.35 : 1, true);
  }

  // Mines (team-coloured, looping blink).
  for (const m of state.mines) {
    const { name, scale } = tierArt(assets, 'projectile.mine', m.tier);
    drawLayoutArt(r.seeded(m), assets, extras.layouts.objects[name], name, m.x, m.y, 0, 'armed', m.team, m.age, 1, true, scale);
  }

  // A distress beacon's rescue: a blinking green ring under each of its ships, sized to it (docs/RESCUES.md).
  const rescue = state.rescue;
  if (rescue && rescue.phase !== 'success' && rescue.phase !== 'lost') {
    const ring = assets.get('ui.rescue-marker');
    const blink = rescueBlinkOn(rescue) ? 1 : 0.35;
    // Only under its flagship (the user, 2026-11-26): one clear target, not a ring per ship.
    const s = rescue.ships[0]?.fleet.leader ?? rescue.ships[0];
    if (s && !s.dead) {
      const k = (s.stats.radius * 2 + 18) / Math.max(1, ring.frames[0].w - 16);
      r.seeded(s).drawSprite(ring, s.x, s.y, 0, state.time, blink, false, k);
    }
  }

  // Elites get a marker ring under them.
  for (const s of state.ships) {
    if (!s.elite) continue;
    const m = tierSpriteScaled(assets, 'ui.elite-marker', s.tier);
    r.seeded(s).drawSprite(m.sprite, s.x, s.y, 0, state.time, 1, false, m.scale);
  }

  // Thruster particles, under the ships.
  extras.particles.draw(r, assets);

  // Draw every other ship first (small ones under big ones), then the
  // command ring and the ship you fly on top.
  const flagship = controlledShip(state);
  const ordered = state.ships.filter((s) => s !== flagship).sort((a, b) => a.tier - b.tier);
  // Commander view: symbol ships' targeting lines first, under everything (fading out toward the target).
  if (view?.targetLines)
    for (const s of ordered) {
      const t = s.target;
      if (!t || t.dead || s.dead || !drawnAsSymbol(state, s, symbolMax)) continue;
      const color = s.team === 'player' ? CONFIG.commander.lineColorPlayer : CONFIG.commander.lineColorEnemy;
      r.drawLine(s.x, s.y, t.x, t.y, color, CONFIG.commander.targetLineAlpha, 0);
    }
  for (const s of ordered) drawShip(r, assets, extras.layouts, s, state.time, drawnAsSymbol(state, s, symbolMax), !!view?.volume);
  if (flagship) {
    // The command ring is also the boost meter: its frames go from empty (first) to full (last).
    const { sprite: ring, scale } = tierSpriteScaled(assets, 'ui.command-ring', flagship.tier);
    r.drawSprite(ring, flagship.x, flagship.y, 0, meterTime(ring, state.boostStamina), state.boostLocked ? 0.45 : 1, false, scale);
    drawShip(r, assets, extras.layouts, flagship, state.time, false, !!view?.volume);
  }
  // Pieces knocked off ships by hits (shipDamage.ts).
  drawDebrisChips(r, state.time);

  // The Leviathan's charged beam (warning line, charge ball, beam), over the ships, and the sparks rushing into the ball.
  for (const s of state.ships) if (s.leviathan?.attack && !s.dead) drawLeviathanBeam(r, assets, s.leviathan, s, state.beamReach, state.time);
  // Its energy balls (they burst on touching your ships) and blood shots.
  const orb = assets.get('boss.leviathan.orb');
  for (const o of state.orbs) r.seeded(o).drawSprite(orb, o.x, o.y, 0, o.age);
  const blood = assets.get('boss.leviathan.blood');
  for (const b of state.blood) r.seeded(b).drawSprite(blood, b.x, b.y, 0, b.age, clamp((b.life - b.age) / 0.2, 0, 1));
  extras.topParticles?.draw(r, assets);

  // Shield bubbles over shielded ships (fading in their last second), and over reinforcements while they can't be hurt.
  for (const s of state.ships) {
    if ((s.shield <= 0 && s.immune <= 0) || s.absorbed) continue;
    const bubble = tierSpriteScaled(assets, 'vfx.shield', s.tier);
    r.seeded(s).drawSprite(bubble.sprite, s.x, s.y, 0, state.time, Math.min(1, Math.max(s.shield > 0 ? s.shieldTime : 0, s.immune * 2)), false, bubble.scale);
  }

  // Frozen ships get an icy overlay.
  for (const s of state.ships) {
    if (s.frozen <= 0 || s.absorbed) continue;
    const ice = tierSpriteScaled(assets, 'vfx.frozen', s.tier);
    r.seeded(s).drawSprite(ice.sprite, s.x, s.y, 0, state.time, Math.min(1, s.frozen * 2), false, ice.scale);
  }

  // Scrambled ships get a glitchy marker.
  for (const s of state.ships) {
    if (s.scrambled <= 0 || s.absorbed) continue;
    r.seeded(s).drawSprite(assets.get('vfx.scrambled'), s.x, s.y - s.stats.radius - 6, 0, state.time, Math.min(1, s.scrambled * 3), false, s.stats.size);
  }

  // An elite's laser warning: a flickering line where its beam is about to go.
  for (const s of state.ships) {
    const kit = s.elite ?? s.allyKit;
    const laser = kit?.skills.find((sk) => sk.id === 'laser');
    if (!laser || !kit || kit.laserCharge <= 0) continue;
    const w = tierArt(assets, 'vfx.laser-warning', s.tier);
    const warn = teamSprite(assets, w.name, s.team);
    const x = s.x + Math.cos(s.angle) * s.stats.gunOffset;
    const y = s.y + Math.sin(s.angle) * s.stats.gunOffset;
    drawBeam(r, warn, x, y, s.angle, laserLength(s, laser), laser.mods.size * w.scale, state.time);
    // The laser's Warning mounts (art.json), at the muzzle.
    const { name, scale } = tierArt(assets, 'vfx.laser', s.tier);
    drawLayoutArt(r.seeded(s), assets, extras.layouts.objects[name], name, x, y, s.angle, 'warning', s.team, state.time, 1, false, scale);
  }

  // Laser beams: one short segment image repeated along the beam's length.
  for (const b of state.beams) {
    // Commander view: symbol ships' beams are thin lines, fading out toward the end.
    if (b.tier <= symbolMax) {
      const color = b.team === 'player' ? CONFIG.commander.lineColorPlayer : CONFIG.commander.lineColorEnemy;
      const fade = 1 - b.age / BEAM_SHOW_TIME;
      r.drawLine(b.x, b.y, b.x + Math.cos(b.angle) * b.length, b.y + Math.sin(b.angle) * b.length, color, 0.9 * fade, 0);
      continue;
    }
    const { name, scale } = tierArt(assets, 'vfx.laser', b.tier);
    drawBeam(r, teamSprite(assets, name, b.team), b.x, b.y, b.angle, b.length, b.width * scale, b.age);
    // The laser's Beam mounts (art.json), at the muzzle.
    drawLayoutArt(r.seeded(b), assets, extras.layouts.objects[name], name, b.x, b.y, b.angle, 'beam', b.team, b.age, 1, false, scale);
  }

  // Energy guns' beams (CONFIG.guns.types.energy): the laser image along the beam up to what it burns,
  // and a searing impact there (vfx.laser-impact, turned to face back up the beam).
  const ED = CONFIG.guns.types.energy.duration;
  for (const b of state.energyBeams) {
    const alpha = Math.min(1, b.age / 0.05, (ED - b.age) / 0.15);
    if (b.tier <= symbolMax) {
      const color = b.team === 'player' ? CONFIG.commander.lineColorPlayer : CONFIG.commander.lineColorEnemy;
      r.drawLine(b.x, b.y, b.x + Math.cos(b.angle) * b.length, b.y + Math.sin(b.angle) * b.length, color, 0.9 * alpha, b.hit ? 0.9 * alpha : 0);
      continue;
    }
    const { name, scale } = tierArt(assets, 'vfx.laser', b.tier);
    // It reaches into the ship to its hull (not just the edge of its hit circle), where it burns it.
    const depth = b.hit && b.target ? hullDepth(b.target, b.hit.x, b.hit.y, Math.cos(b.angle), Math.sin(b.angle)) : 0;
    drawBeam(r, teamSprite(assets, name, b.team), b.x, b.y, b.angle, b.length + depth, scale, b.age, alpha);
    drawLayoutArt(r.seeded(b), assets, extras.layouts.objects[name], name, b.x, b.y, b.angle, 'beam', b.team, b.age, alpha, false, scale);
    if (b.hit) {
      const imp = tierArt(assets, 'vfx.laser-impact', b.tier);
      const hx = b.hit.x + Math.cos(b.angle) * depth;
      const hy = b.hit.y + Math.sin(b.angle) * depth;
      r.seeded(b).drawSprite(teamSprite(assets, imp.name, b.team), hx, hy, b.angle + Math.PI, state.time, alpha, false, imp.scale);
    }
  }

  drawSkillObjects(state, r, assets, extras);

  // Point Defense Cannons: two small turrets on the flagship, pointing where they aim.
  const pdcShip = controlledShip(state);
  if (pdcShip && !pdcShip.dead && ownedSkill(state, 'pdc')) {
    const cannon = teamSprite(assets, 'pdc.cannon', 'player');
    pdcPositions(pdcShip).forEach((p, i) => r.drawSprite(cannon, p.x, p.y, state.pdc.cannons[i].angle, state.time, 1, false, pdcShip.stats.size));
  }

  for (const b of state.bullets) {
    // Commander view: symbol ships' shots (and missiles) are HUD shots, or not drawn at all (Settings).
    if (b.tier <= symbolMax) {
      if (view?.shots) {
        const angle = b.homing > 0 ? (b.facing ?? Math.atan2(b.vy, b.vx)) : Math.atan2(b.vy, b.vx);
        drawLayoutArt(r.seeded(b), assets, extras.layouts.objects['projectile.hud'], 'projectile.hud', b.x, b.y, angle, 'flying', b.team, state.time);
      }
      continue;
    }
    const { name, scale } = tierArt(assets, b.sprite, b.tier);
    if (b.homing > 0) {
      // Missiles are drawn from their layout (art.json): Inert until they fire up, then Fired
      // (with their flame mount). They point where they face, which can differ from where they fly.
      const angle = b.facing ?? Math.atan2(b.vy, b.vx);
      drawLayoutArt(r.seeded(b), assets, extras.layouts.objects[name], name, b.x, b.y, angle, b.lit ? 'fired' : 'inert', b.team, state.time, 1, true, scale);
    } else drawLayoutArt(r.seeded(b), assets, extras.layouts.objects[name], name, b.x, b.y, Math.atan2(b.vy, b.vx), 'flying', b.team, state.time, 1, true, scale);
  }

  // Flagship debris: each piece is one frame of vfx.debris, spinning, fading out at the end.
  const debris = state.debris.length ? teamSprite(assets, 'vfx.debris', 'player') : null;
  for (const d of state.debris) {
    const sprite = d.team === 'player' ? debris! : teamSprite(assets, 'vfx.debris', d.team);
    const frame = d.piece % sprite.frames.length;
    const fade = clamp((d.life - d.age) / (d.life * 0.4), 0, 1);
    r.seeded(d).drawSprite(sprite, d.x, d.y, d.angle, sprite.fps > 0 ? (frame + 0.5) / sprite.fps : 0, fade, false, d.scale);
  }

  for (const e of state.effects) {
    const { x, y } = effectSpot(assets, extras.layouts, e);
    const fx = tierSpriteScaled(assets, e.sprite, e.tier);
    r.seeded(e).drawSprite(fx.sprite, x, y, e.angle, e.age, 1, false, e.scale * fx.scale);
  }

  // An ally you called: the seconds it stays, above its flagship, over every ship and effect.
  for (const ally of state.allies.active) {
    const s = ally.ships[0]?.fleet.leader ?? ally.ships[0];
    if (!s || s.dead) continue;
    drawWorldText(r, assets, `${Math.ceil(Math.max(0, ally.left))}s`, s.x, s.y - s.stats.radius - 10, CONFIG.allies.timerColor);
  }

  // The Leviathan's entrance: its words, typing across the top third (pixel font, inside the game picture).
  const words = introText(state.bossIntro);
  if (words) drawPixelText(r, assets, words.text, words.full, CONFIG.leviathan.intro, words.alpha);
  // ...and a flash over everything as the rift tears open.
  const it = state.bossIntro;
  const I = CONFIG.leviathan.intro;
  if (it && it.t >= I.riftAt && it.t < I.riftAt + I.flashTime) r.fillView(I.glow, I.flash * (1 - (it.t - I.riftAt) / I.flashTime));

  // Arrows at the screen edge pointing to things you can't see.
  const wreckArrow = assets.get('ui.arrow.wreck');
  for (const w of state.wrecks) drawEdgeArrow(r, wreckArrow, w.x, w.y, state.time);
  const enemyArrow = assets.get('ui.arrow.enemy');
  const eliteArrow = assets.get('ui.arrow.elite');
  const leviathanArrow = assets.get('ui.arrow.leviathan');
  const E = CONFIG.edgeMarkers;
  // Elites and the Leviathan: bigger arrows, a little further in (the Leviathan's purple).
  const bigInset = E.arrowInset + E.bigArrowExtraInset;
  const sensor = state.sensor;
  for (const s of state.ships) {
    if (s.team !== 'enemy' || s.parasite) continue;
    // The Leviathan's arrow: unless the sensor glitch lost it for a moment; glitching now and then.
    if (s.leviathan) {
      if (sensor && sensor.hideArrow > 0) continue;
      const art = sensor && sensor.arrowGlitch > 0 ? glitchedSprite(leviathanArrow, sensor.arrowSeed) : leviathanArrow;
      drawEdgeArrow(r, art, s.x, s.y, state.time, 1, bigInset, true, E.bigArrowScale);
    }
    else if (s.elite) drawEdgeArrow(r, eliteArrow, s.x, s.y, state.time, 1, bigInset, true, E.bigArrowScale);
    else drawEdgeArrow(r, enemyArrow, s.x, s.y, state.time);
  }
  // A distress beacon off-screen: a blinking green arrow toward it.
  const beacon = state.rescue;
  if (beacon && beacon.phase !== 'success' && beacon.phase !== 'lost' && beacon.ships.length && rescueBlinkOn(beacon)) {
    const lead = beacon.ships[0];
    drawEdgeArrow(r, assets.get('ui.arrow.rescue'), lead.x, lead.y, state.time, 1, bigInset, true, E.bigArrowScale);
  }
  // The sensor glitch's false readings: arrows just like the Leviathan's.
  for (const d of sensor?.decoys ?? [])
    drawEdgeArrow(r, d.glitch > 0 ? glitchedSprite(leviathanArrow, d.glitchSeed) : leviathanArrow, d.x, d.y, state.time, 1, bigInset, true, E.bigArrowScale);
  // Loot: a dot in its rarity's colour, on a ring further in than the arrows (a clear gap past the
  // biggest arrow), so they never overlap. A quality-of-life drop's dot pulses gently, so it's noticed.
  const k = Math.max(1, r.worldScale);
  // How far in the arrows reach (screen pixels from the edge), the big ones included.
  const arrowsReach = Math.max(
    E.arrowInset + (Math.max(wreckArrow.frames[0].w, enemyArrow.frames[0].w) * k) / 2,
    bigInset + (Math.max(eliteArrow.frames[0].w, leviathanArrow.frames[0].w) * E.bigArrowScale * k) / 2,
  );
  const pulse = 0.6 + 0.4 * Math.sin(state.time * 4);
  for (const l of state.loot) {
    const dot = assets.get(`ui.dot.loot.${l.item ? l.item.rarity : 'merge-module'}`);
    const inset = arrowsReach + E.lootDotGap + (dot.frames[0].w * k) / 2;
    drawEdgeArrow(r, dot, l.x, l.y, state.time, l.qol ? pulse : 1, inset, false);
  }
}

/** What the newer skills left in the world (see moreSkills.ts), each drawn from its own art. */
function drawSkillObjects(state: GameState, r: PixelRenderer, assets: Assets, extras: ArtExtras) {
  for (const o of state.skillObjs) {
    switch (o.kind) {
      case 'crescent': {
        // Spins as it flies; fades out at the very end.
        const spin = o.age * CONFIG.crescent.spin * Math.PI * 2;
        const alpha = clamp((o.life - o.age) / 0.15, 0, 1);
        r.seeded(o).drawSprite(assets.get('vfx.crescent'), o.x, o.y, spin, o.age, alpha, false, o.scale);
        break;
      }
      case 'ionBall': {
        // Flickers faster just before it blows up.
        const left = o.life - o.age;
        const alpha = left < 0.25 && Math.floor(left * 30) % 2 === 0 ? 0.5 : 1;
        r.seeded(o).drawSprite(teamSprite(assets, 'vfx.ion-ball', o.team), o.x, o.y, 0, state.time + o.angle, alpha, false, o.scale);
        break;
      }
      case 'arcBolt': {
        const fx = o.fromX ?? o.x;
        const fy = o.fromY ?? o.y;
        const length = Math.hypot(o.x - fx, o.y - fy);
        drawBeam(r, teamSprite(assets, 'vfx.arc', o.team), fx, fy, Math.atan2(o.y - fy, o.x - fx), length, o.scale, o.age);
        break;
      }
      case 'lance': {
        // An elite's lance flickers thin and faint while it's only a warning.
        const warn = o.age < (o.warning ?? 0);
        if (warn && Math.floor(o.age * 16) % 2) break;
        drawBeam(r, teamSprite(assets, 'vfx.plasma-lance', o.team), o.x, o.y, o.angle, o.length ?? 0, warn ? o.scale * 0.3 : o.scale, state.time);
        break;
      }
      case 'splitBeam': {
        // A short streak behind the beam's tip.
        const len = Math.min(CONFIG.splitBeam.streak * o.scale, o.age * CONFIG.splitBeam.speed);
        drawBeam(r, teamSprite(assets, 'vfx.split-beam', o.team), o.x - Math.cos(o.angle) * len, o.y - Math.sin(o.angle) * len, o.angle, len, o.scale, state.time);
        break;
      }
      case 'pod': {
        // Fades out over its last 0.3 s.
        const alpha = clamp((o.life - o.age) / 0.3, 0, 1);
        r.seeded(o).drawSprite(teamSprite(assets, 'vfx.pod', o.team), o.x, o.y, o.angle, state.time, alpha, false, o.scale);
        break;
      }
      case 'well': {
        // The swirl is drawn to the well's radius, fading in and out.
        const sprite = teamSprite(assets, 'vfx.gravity-well', o.team);
        const alpha = clamp(Math.min(o.age, o.life - o.age) / 0.25, 0, 1) * CONFIG.gravityWell.alpha;
        r.seeded(o).drawSprite(sprite, o.x, o.y, o.age * 2, state.time, alpha, false, o.radius / (sprite.frames[0].w / 2));
        break;
      }
      case 'scrambleWave': {
        const alpha = clamp((o.life - o.age) / 0.2, 0, 1);
        r.seeded(o).drawSprite(teamSprite(assets, 'vfx.scramble-wave', o.team), o.x, o.y, o.angle, state.time, alpha, false, o.scale);
        break;
      }
      case 'thrown': {
        // The tractor beam holds it while it speeds up; then the wreck flies on its own.
        const ship = o.owner;
        if (ship && !ship.dead && o.age < CONFIG.tractorBeam.beamTime) {
          const len = Math.hypot(o.x - ship.x, o.y - ship.y);
          drawBeam(r, teamSprite(assets, 'vfx.tractor-beam', o.team), ship.x, ship.y, Math.atan2(o.y - ship.y, o.x - ship.x), len, o.scale, state.time);
        }
        const w = o.wreck;
        if (w) {
          const { name, scale } = tierArt(assets, SHIP_TYPES[w.type].sprites.ship, w.tier, '.wreck', false);
          drawLayoutArt(r.seeded(o), assets, extras.layouts.objects[name], name, o.x, o.y, w.angle, 'drifting', null, state.time, 1, true, scale);
        }
        break;
      }
      case 'scrap': {
        // An elite's scrap charge: a flickering ring where it will blow up.
        const sprite = teamSprite(assets, 'vfx.wreck-radius', o.team);
        if (Math.floor(o.age * 10) % 2 === 0) r.seeded(o).drawSprite(sprite, o.x, o.y, 0, 0, 1, false, o.radius / (sprite.frames[0].w / 2));
        break;
      }
      case 'wall': {
        // One shimmering segment image repeated along each stretch of the wall; it fades in its last half second.
        const pts = o.points ?? [];
        const alpha = clamp((o.life - o.age) / 0.5, 0, 1);
        const seg = teamSprite(assets, 'vfx.force-wall', o.team);
        for (let i = 0; i + 1 < pts.length; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          const angle = Math.atan2(b.y - a.y, b.x - a.x);
          r.seeded(seedOf(o) + i).drawSprite(seg, (a.x + b.x) / 2, (a.y + b.y) / 2, angle, state.time + i * 0.07, alpha, false, Math.max(o.scale, Math.hypot(b.x - a.x, b.y - a.y) / seg.frames[0].w));
        }
        break;
      }
      case 'hijackPulse': {
        const sprite = teamSprite(assets, 'vfx.hijack-pulse', o.team);
        r.seeded(o).drawSprite(sprite, o.x, o.y, 0, o.age, 1 - o.age / o.life, false, Math.max(0.05, o.radius / (sprite.frames[0].w / 2)));
        break;
      }
    }
  }
}

/** A beam: one short segment image repeated along its length, scaled by `width`. */
export function drawBeam(r: PixelRenderer, seg: Sprite, x: number, y: number, angle: number, length: number, width: number, time: number, alpha = 1, overlap = 0) {
  // `overlap`: art pixels each segment overlaps the next (no seams between solid segments when turned).
  const step = (seg.frames[0].w - overlap) * width;
  // Nearly no width (a beam fading out): nothing to draw, and a near-zero step would mean millions of segments.
  if (!(step >= 0.5)) return;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  // Only the part on screen (beams can reach far past it).
  const v = r.view;
  const pad = step + seg.frames[0].h * width;
  let lo = 0;
  let hi = length;
  for (const [p, d, min, max] of [
    [x, dx, v.x - pad, v.x + v.w + pad],
    [y, dy, v.y - pad, v.y + v.h + pad],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (p < min || p > max) return;
      continue;
    }
    const t1 = (min - p) / d;
    const t2 = (max - p) / d;
    lo = Math.max(lo, Math.min(t1, t2));
    hi = Math.min(hi, Math.max(t1, t2));
  }
  if (hi <= lo) return;
  const first = Math.max(0, Math.floor(lo / step));
  const last = Math.min(Math.ceil(length / step), Math.ceil(hi / step));
  for (let i = first; i < last; i++) r.drawSprite(seg, x + dx * (i + 0.5) * step, y + dy * (i + 0.5) * step, angle, time, alpha, false, width);
}

/** Draws one ship, plus a small health bar under it if it's damaged. */
function drawShip(r: PixelRenderer, assets: Assets, layouts: ArtLayoutsFile, s: Ship, time: number, symbol: boolean, volume = false) {
  if (s.absorbed) return; // already inside the ship it's merging into
  if (s.leviathan) return drawLeviathan(r, assets, s.leviathan, s.x, s.y, s.angle, time, volume, Math.max(0, s.hp) / s.stats.maxHp);
  // A Leviathan's parasite: its own little sprite (boss.leviathan.parasite, facing right).
  if (s.parasite) {
    const art = assets.get('boss.leviathan.parasite');
    const t = time + (s.id % 7) * 0.13;
    r.seeded(s).drawRotated(art, s.x, s.y, s.angle, t);
    const flash = hitFlashOf(s);
    if (flash > 0) r.seeded(s).drawRotated(silhouette(art, '#ffffff'), s.x, s.y, s.angle, t, flash);
    return;
  }
  // Commander view (and ships too small after detail steps): a HUD symbol by tier, fixed size on screen.
  if (symbol) {
    r.drawSprite(symbolSprite(assets, shipArtBase(s), s.tier), s.x, s.y, 0, time, 1, true);
    if (s.hijackedFrom) r.drawSprite(teamSprite(assets, 'ui.hijack-heart', s.team), s.x, s.y - CONFIG.hijack.heartGap / r.worldScale - 6 / r.worldScale, 0, time, 1, true);
    return;
  }
  // Dash trail behind the ship, pointing back along its movement. Plays once per dash.
  if (s.fleet.dashTime > 0 && !isMergePart(s)) {
    const d = tierArt(assets, 'vfx.dash', s.tier);
    const trail = teamSprite(assets, d.name, s.team);
    r.seeded(s).drawSprite(trail, s.x, s.y, Math.atan2(s.vy, s.vx), CONFIG.dash.duration - s.fleet.dashTime, 1, false, d.scale);
  }
  const { name: base, scale } = tierArt(assets, shipArtBase(s), s.tier, '', false);
  // Ships flying into a merge fade out as they reach the core.
  let alpha = 1;
  if (s.merge && isMergePart(s)) {
    const core = s.merge.core;
    alpha = clamp(Math.hypot(core.x - s.x, core.y - s.y) / (core.stats.radius * 2), 0.3, 1);
  }
  const layout = layouts.ships[base];
  if (s.ghost) {
    // Cloaked: the stars behind show through it, slightly shifted, like glass; the ship itself is faint
    // (yours so you can still follow them, an elite's so it stays fair).
    const file = layout?.base[s.thrust] ?? layout?.base.idle;
    r.seeded(s).drawRefracted(assets.get(file ? fileSprite(file) : base), s.x, s.y, s.angle, time, CONFIG.cloak.refraction, scale);
    alpha *= s.team === 'player' ? CONFIG.cloak.ownAlpha : CONFIG.elite.cloakAlpha;
  }
  // A hijacked ship flickers in its last second before it switches back.
  if (s.hijacked > 0 && s.hijacked < 1 && Math.floor(s.hijacked * 10) % 2) alpha *= 0.4;
  // As a 3D hull, banking and pitching (CONFIG.volume); its parts and guns move with it.
  const vol = shipVolume(r, assets, layouts, s, volume && !s.ghost);
  // Damage marks where it was hit (shipDamage.ts; not while cloaked).
  const marks =
    CONFIG.damage.enabled && !s.ghost
      ? (hull: Sprite, spot: (x: number, y: number) => { x: number; y: number }, k: number, t?: DecorTilt) => drawDamage(r, assets, s, s.tier, hull, spot, s.x, s.y, s.angle, k, alpha, time, t)
      : undefined;
  drawLayoutArt(r.seeded(s), assets, layout, base, s.x, s.y, s.angle, s.thrust, null, time, alpha, true, scale, vol.tilt, marks, hitFlashOf(s) * alpha, s.hue ?? 0);
  // Gun images (turrets) on top, turned to where each gun points.
  gunsOf(s).forEach((g, i) => {
    const p = vol.spot(g.x, g.y);
    if (g.image) r.seeded(seedOf(s) + 1000 + i).drawAttached(gunSprite(assets, g), s.x, s.y, s.angle, p.x, p.y, s.gunAim[i] ?? g.angle, time, alpha);
  });
  // A hijacked ship keeps its old side's art, so a heart above it shows who it fights for
  // (in that side's colour; kept the same size on screen at any zoom).
  if (s.hijackedFrom) {
    const heart = teamSprite(assets, 'ui.hijack-heart', s.team);
    r.drawSprite(heart, s.x, s.y - s.stats.radius - CONFIG.hijack.heartGap / r.worldScale, 0, time, alpha, true);
  }
  const maxHp = s.stats.maxHp;
  if (s.hp < maxHp) {
    const w = Math.round(16 * s.stats.size);
    const x = s.x - w / 2;
    const y = s.y + s.stats.radius + 4;
    r.fillRect(x, y, w, 1, '#000000');
    r.fillRect(x, y, Math.max(1, Math.round((w * s.hp) / maxHp)), 1, s.team === 'player' ? '#7fe07f' : '#ff6b5a');
  }
}

/**
 * A Leviathan: the head at the bottom, then each segment on top of the one before, so the tail
 * is on top. Its art faces up (the game's art faces right), so every piece turns a quarter more.
 * The side-view head shows while it turns (mirrored for the other direction).
 */
export function drawLeviathan(r: PixelRenderer, assets: Assets, body: LeviathanBody, x: number, y: number, angle: number, time: number, volume = false, health = 1) {
  // Its pieces roll as they turn (CONFIG.leviathan.roll; its head too, in every view). Not in RotSprite mode.
  const roll = volume && r.rotation !== 'rotsprite';
  const shape = body.layout.volume ?? DEFAULT_VOLUME;
  const step = (CONFIG.leviathan.roll.step * Math.PI) / 180;
  // A mirrored head (looking the other way) rolls the other way before it's mirrored, so it dips to the same side as its body.
  const rolled = (sprite: Sprite, p: LeviathanPiece, mirrored = false) => (roll ? tiltedSprite(sprite, shape, mirrored ? -p.bank : p.bank, 0, false, step, 'up') : sprite);
  const tint = bodyTint(assets, body);
  // A rift jump: both rifts, behind the body (it swims into one and out of the other), standing across its way.
  if (body.rift) {
    const rift = assets.get('boss.leviathan.rift');
    const open = riftOpenness(body.rift);
    const frame = Math.min(rift.frames.length - 1, Math.floor(open * rift.frames.length));
    const R = CONFIG.leviathan.rift;
    for (const [rx, ry, ra] of [
      [body.rift.ax, body.rift.ay, body.rift.aAngle],
      [body.rift.bx, body.rift.by, body.rift.bAngle],
    ])
      if (open > 0) r.drawSprite(rift, rx, ry, ra, frame / Math.max(1, rift.fps), Math.min(1, open * 2), false, R.scale);
  }
  // Shadows on itself (ShipArt → Bosses → Shadows): where a piece nearer the tail crosses over another,
  // its outline shifted the way the light goes darkens the one under it, inside that one's outline only.
  // Found from the hit circles, so a body that doesn't cross itself costs nothing.
  const shadow = shadowOf(body.layout);
  const dir = (shadow.direction * Math.PI) / 180;
  const sx = Math.cos(dir) * shadow.distance;
  const sy = Math.sin(dir) * shadow.distance;
  const placeOf = (p: LeviathanPiece) => (p.kind === 'head' ? { px: x, py: y, pa: angle } : { px: p.x, py: p.y, pa: p.angle });
  // How far a piece's picture reaches from its pivot (its farthest corner), × its bulge: the quick overlap test.
  const extentOf = (p: LeviathanPiece) => {
    const sp = leviathanPieceArt(assets, body, p.kind).sprite;
    const f = sp.frames[0];
    return Math.hypot(Math.max(sp.anchorX, f.w - sp.anchorX), Math.max(sp.anchorY, f.h - sp.anchorY)) * p.scale;
  };
  const extents = shadow.enabled ? body.pieces.map(extentOf) : [];
  const drawSelfShadow = (index: number, under: Sprite, px: number, py: number, pa: number, flip: boolean) => {
    const me = body.pieces[index];
    const mine = extents[index];
    const casters: number[] = [];
    for (let j = index + Math.max(1, shadow.skip + 1); j < body.pieces.length; j++) {
      if (pieceGone(body, j)) continue;
      const o = body.pieces[j];
      const at = placeOf(o);
      const d = mine + extents[j];
      if ((at.px + sx - px) ** 2 + (at.py + sy - py) ** 2 < d * d) casters.push(j);
    }
    if (!casters.length) return;
    r.layer(px, py, mine + 2, shadow.opacity, (mode) => {
      for (const j of casters) {
        const o = body.pieces[j];
        const at = placeOf(o);
        const oart = leviathanPieceArt(assets, body, o.kind);
        const oflip = o.kind === 'head' && oart.mirror;
        r.drawAttached(rolled(silhouette(oart.sprite, shadow.color), o, oflip), at.px + sx, at.py + sy, at.pa, 0, 0, Math.PI / 2, time, 1, o.scale, oflip);
      }
      // Keep only what falls on this piece.
      mode('destination-in');
      r.drawAttached(under, px, py, pa, 0, 0, Math.PI / 2, time, 1, me.scale, flip);
    });
  };
  // Fins by piece: drawn just under or over their piece, so they keep its place in the layering.
  const fins = new Map<LeviathanPiece, number[]>();
  body.layout.fins.forEach((fin, i) => {
    const p = finPiece(body, fin);
    fins.set(p, [...(fins.get(p) ?? []), i]);
  });
  body.pieces.forEach((p, index) => {
    // Consumed by its death (leviathanDeath.ts): gone, fins too.
    if (pieceGone(body, index)) return;
    const own = fins.get(p) ?? [];
    for (const i of own) if (!body.layout.fins[i].front) drawFin(r, assets, body, i, time, tint);
    const art = leviathanPieceArt(assets, body, p.kind);
    const { mirror } = art;
    // Gradients (ShipArt → Bosses): each image row gets the colour of where it falls along the body.
    const sprite = tint ? tintedSprite(art.sprite, tint.gradients, tint.sig, tint.rows(p.behind, p.scale, art.sprite.anchorY)) : art.sprite;
    const px = p.kind === 'head' ? x : p.x;
    const py = p.kind === 'head' ? y : p.y;
    const pa = p.kind === 'head' ? angle : p.angle;
    const flip = p.kind === 'head' && mirror;
    r.drawAttached(rolled(sprite, p, flip), px, py, pa, 0, 0, Math.PI / 2, time, 1, p.scale, flip);
    // Its damage marks (not on its head, whose pictures change and mirror): torn, burnt flesh and wounds.
    if (index > 0 && CONFIG.damage.enabled) {
      const bank = snapTilt(p.bank, step);
      const spot = roll && bank ? (ox: number, oy: number) => tiltedSpot(sprite, shape, ox, oy, bank, 0, 'up') : (ox: number, oy: number) => ({ x: ox, y: oy });
      drawPieceDamage(r, assets, p, health, sprite, spot, px, py, pa + Math.PI / 2, p.scale, time, roll && bank ? { bank, pitch: 0, step, shape, facing: 'up' } : undefined);
    }
    // Shadows of pieces further down the body crossing over this one (they're drawn on top of it).
    if (shadow.enabled) drawSelfShadow(index, rolled(art.sprite, p, flip), px, py, pa, flip);
    // A hit flash: a light silhouette of the piece over it, fading out (CONFIG.leviathan.flash).
    const flash = body.flash[index] ?? 0;
    if (flash > 0.02) r.drawAttached(rolled(silhouette(art.sprite, CONFIG.leviathan.flash.color), p, flip), px, py, pa, 0, 0, Math.PI / 2, time, Math.min(1, flash), p.scale, flip);
    for (const i of own) if (body.layout.fins[i].front) drawFin(r, assets, body, i, time, tint);
  });
}

/** The pixel font's letters, in the order of its image's cells (tools/make-pixel-font.mjs). */
export const FONT_CHARS = ` ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,!?'"-:;()/+=%&*`;

/**
 * A line of text in the pixel font (ui.font.pixel: one cell per letter), centred across the
 * screen at `textAt` of its height, inside the game picture. `typed` is drawn; `full` is the whole
 * line, so the typed part doesn't shift while it grows. Each font pixel is a whole number of game
 * pixels (about `textPixel` screen pixels on a 1080-tall screen), with a shadow under it.
 */
function drawPixelText(
  r: PixelRenderer,
  assets: Assets,
  typed: string,
  full: string,
  look: { textPixel: number; textAt: number; textColor: string; textShadow: string },
  alpha: number,
) {
  const font = assets.get('ui.font.pixel');
  const { buffer, height } = r.scales;
  const ws = r.worldScale;
  const cell = font.frames[0].w;
  // Buffer pixels per font pixel: whole, so the letters stay crisp.
  const k = Math.max(1, Math.round((look.textPixel * height) / 1080 / buffer));
  const v = r.view;
  const width = full.length * cell * k;
  const left = (v.w * ws - width) / 2;
  const mid = v.h * ws * look.textAt;
  const lit = { ...silhouette(font, look.textColor), glow: font.glow };
  const shadow = silhouette(font, look.textShadow);
  for (const [sprite, off] of [
    [shadow, k],
    [lit, 0],
  ] as const)
    [...typed].forEach((ch, i) => {
      const index = FONT_CHARS.indexOf(ch);
      if (index <= 0) return;
      const bx = Math.round(left + (i + 0.5) * cell * k) + off;
      const by = Math.round(mid) + off;
      r.drawSprite(sprite, v.x + bx / ws, v.y + by / ws, 0, index / Math.max(1, font.fps), alpha, false, k / ws);
    });
}

/**
 * A short label in the pixel font at a world spot (centred, bottom at y), each font pixel about
 * 2 screen pixels on a 1080p screen whatever the zoom, with a dark shadow.
 */
function drawWorldText(r: PixelRenderer, assets: Assets, text: string, x: number, y: number, color: string) {
  const font = assets.get('ui.font.pixel');
  const { buffer, height } = r.scales;
  const ws = r.worldScale;
  const cell = font.frames[0].w;
  const k = Math.max(1, Math.round((2 * height) / 1080 / buffer));
  const v = r.view;
  const width = text.length * cell * k;
  const left = Math.round((x - v.x) * ws - width / 2);
  const mid = Math.round((y - v.y) * ws - (font.frames[0].h * k) / 2);
  const lit = silhouette(font, color);
  const shadow = silhouette(font, '#000');
  for (const [sprite, off] of [
    [shadow, k],
    [lit, 0],
  ] as const)
    [...text].forEach((ch, i) => {
      const index = FONT_CHARS.indexOf(ch);
      if (index <= 0) return;
      const bx = left + (i + 0.5) * cell * k + off;
      r.drawSprite(sprite, v.x + bx / ws, v.y + (mid + off) / ws, 0, index / Math.max(1, font.fps), 1, false, k / ws);
    });
}

/** A sprite's silhouette in one colour (same frames and anchor), made once per sprite and colour. */
const silhouettes = new WeakMap<Sprite, Map<string, Sprite>>();
function silhouette(sprite: Sprite, color: string): Sprite {
  let byColor = silhouettes.get(sprite);
  if (!byColor) silhouettes.set(sprite, (byColor = new Map()));
  let out = byColor.get(color);
  if (!out) {
    const frames = sprite.frames.map((f) => {
      const c = document.createElement('canvas');
      c.width = f.w;
      c.height = f.h;
      const g = c.getContext('2d')!;
      g.drawImage(f.image, f.sx, f.sy, f.w, f.h, 0, 0, f.w, f.h);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = color;
      g.fillRect(0, 0, f.w, f.h);
      return { image: c, sx: 0, sy: 0, w: f.w, h: f.h };
    });
    out = { ...sprite, frames, glow: undefined };
    byColor.set(color, out);
  }
  return out;
}

/**
 * A fin's shape now: its image, root point (in the image), size, and its bones (each one's start
 * in the world, the way it points, and which columns of the image it carries). null = no image.
 */
export function finGeometry(assets: Assets, body: LeviathanBody, i: number) {
  const fin = body.layout.fins[i];
  const file = fin.image ?? DEFAULT_FIN_IMAGE;
  const name = fileSprite(file);
  if (!assets.has(name)) return null;
  const sprite = assets.get(name);
  const { w, h } = sprite.frames[0];
  const root = body.layout.finImages[file] ?? { x: 0, y: h / 2 };
  const at = finRoot(body, fin);
  const angles = body.fins[i]?.angles ?? [at.angle];
  const n = angles.length;
  // The image from its root to its right edge is shared out between the bones.
  const step = Math.max(1, w - root.x) / n;
  const bones: { x: number; y: number; angle: number; u0: number; u1: number; start: number }[] = [];
  let x = at.x;
  let y = at.y;
  for (let k = 0; k < n; k++) {
    const start = root.x + k * step;
    // The first bone also carries anything left of the root; each later one starts a pixel early, so no seam shows.
    const u0 = k === 0 ? 0 : Math.floor(start) - 1;
    const u1 = k === n - 1 ? w : Math.ceil(root.x + (k + 1) * step);
    bones.push({ x, y, angle: angles[k], u0, u1, start });
    x += Math.cos(angles[k]) * step * at.scale;
    y += Math.sin(angles[k]) * step * at.scale;
  }
  return { sprite, root, scale: at.scale, flip: fin.flip, bones, tip: { x, y }, rest: at, length: (w - root.x) * at.scale };
}

/** A fin, bending at its joints: one slice of its image per bone. */
function drawFin(r: PixelRenderer, assets: Assets, body: LeviathanBody, i: number, time: number, tint: BodyTint | null) {
  const g = finGeometry(assets, body, i);
  if (!g) return;
  // A fin takes the gradient colour of where its root sits along the body (one colour all over).
  let sprite = g.sprite;
  if (tint) {
    const fin = body.layout.fins[i];
    const p = finPiece(body, fin);
    sprite = tintedSprite(sprite, tint.gradients, tint.sig, { a: tint.rows(p.behind - fin.x * p.scale, 0, 0).a, b: 0 });
  }
  for (const b of g.bones) r.drawSlice(sprite, time, b.u0, b.u1, b.start - b.u0, g.root.y, b.x, b.y, b.angle, g.scale, g.flip);
}

/** A Leviathan's gradients for this frame, and where an image row falls along its body. */
interface BodyTint {
  gradients: BossGradient[];
  sig: string;
  /** For a piece `behind` the head at size `scale` whose pivot is row `anchorY`: t = a + b × row. */
  rows: (behind: number, scale: number, anchorY: number) => RowT;
}

/** Its shown gradients, or null when there are none. The body runs from the tip of the head (top view) to the end of the tail. */
function bodyTint(assets: Assets, body: LeviathanBody): BodyTint | null {
  const gradients = shownGradients(body.layout.gradients);
  if (gradients.length === 0) return null;
  const head = body.pieces[0];
  const tail = body.pieces[body.pieces.length - 1];
  const hs = assets.get(PIECE_SPRITES.head);
  const ts = assets.get(PIECE_SPRITES.tail);
  const front = head.behind + (solidRows(hs.frames[0]).top - hs.anchorY) * head.scale;
  const back = tail.behind + (solidRows(ts.frames[0]).bottom + 1 - ts.anchorY) * tail.scale;
  const len = Math.max(1, back - front);
  return {
    gradients,
    sig: JSON.stringify(gradients),
    rows: (behind, scale, anchorY) => ({ a: (behind - anchorY * scale - front) / len, b: scale / len }),
  };
}

/** The first and last rows of an image with anything drawn in them (kept per image). */
const solidCache = new WeakMap<Frame, { top: number; bottom: number }>();
function solidRows(f: Frame) {
  let found = solidCache.get(f);
  if (found) return found;
  const c = document.createElement('canvas');
  c.width = f.w;
  c.height = f.h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(f.image, f.sx, f.sy, f.w, f.h, 0, 0, f.w, f.h);
  const d = ctx.getImageData(0, 0, f.w, f.h).data;
  let top = f.h;
  let bottom = -1;
  for (let y = 0; y < f.h; y++)
    for (let x = 0; x < f.w; x++)
      if (d[(y * f.w + x) * 4 + 3] > 0) {
        top = Math.min(top, y);
        bottom = y;
        break;
      }
  found = bottom < 0 ? { top: 0, bottom: f.h - 1 } : { top, bottom };
  solidCache.set(f, found);
  return found;
}

/**
 * The Leviathan's charged beam (CONFIG.leviathan.beam), drawn over it: while charging, a warning line
 * where it will fire and the charge ball growing and quivering at its mouth; then the beam itself (its
 * rounded start at the mouth, then its segment repeated), thicker as it fires and thinning out at the end.
 */
export function drawLeviathanBeam(r: PixelRenderer, assets: Assets, body: LeviathanBody, head: { x: number; y: number; angle: number }, reach: number, time: number) {
  const a = body.attack;
  if (!a || a.phase === 'aim') return;
  const B = CONFIG.leviathan.beam;
  const o = beamOrigin(body, head, a.side);
  const dx = Math.cos(o.angle);
  const dy = Math.sin(o.angle);
  if (a.phase === 'charge') {
    const k = clamp(a.t / B.chargeTime, 0, 1);
    drawBeam(r, teamSprite(assets, 'boss.leviathan.beam-warning', 'enemy'), o.x, o.y, o.angle, reach, 1, time, 0.25 + 0.55 * k);
    // The ball grows (fast at first), shaking more and more, with a quick wobble in size.
    const q = B.ballQuiver * k;
    const grow = B.ballStart + (1 - B.ballStart) * (1 - (1 - k) ** 2);
    const size = grow * (1 + 0.07 * Math.sin(time * 47) * k);
    r.seeded(o).drawSprite(assets.get('boss.leviathan.charge-ball'), o.x + (Math.random() * 2 - 1) * q, o.y + (Math.random() * 2 - 1) * q, 0, time, 1, false, size);
    return;
  }
  const thick = beamThickness(a) * (1 + 0.03 * Math.sin(time * 60));
  if (thick < 0.05) return;
  const start = assets.get('boss.leviathan.beam-start');
  const capW = start.frames[0].w * thick;
  r.drawSprite(start, o.x + (dx * capW) / 2, o.y + (dy * capW) / 2, o.angle, time, 1, false, thick);
  // Its segments overlap a little, so no seams show between them at an angle; the first tucks under the start.
  drawBeam(r, assets.get('boss.leviathan.beam'), o.x + dx * (capW - thick), o.y + dy * (capW - thick), o.angle, reach, thick, time, 1, 2);
  // A looping impact on every ship it burns (each a little out of step, so they don't pulse together).
  const impact = assets.get('boss.leviathan.beam-impact');
  a.hits.forEach((h, i) => r.seeded(h).drawSprite(impact, h.x, h.y, o.angle, time + i * 0.37, 1, false, Math.max(0.6, thick)));
}

/** The image a Leviathan piece shows now (the head: top or side view), and whether it's mirrored. */
export function leviathanPieceArt(assets: Assets, body: LeviathanBody, kind: PieceKind) {
  if (kind !== 'head' || body.view === 0) return { sprite: assets.get(PIECE_SPRITES[kind]), mirror: false };
  // Both turning heads are drawn for one direction and mirrored for the other.
  const sprite = Math.abs(body.view) === 1 && assets.has(HALF_SIDE_HEAD_SPRITE) ? HALF_SIDE_HEAD_SPRITE : SIDE_HEAD_SPRITE;
  // Mouth open while it charges and fires its beam, and while it roars.
  const open = Math.abs(body.view) === 2 && ((body.attack && body.attack.phase !== 'aim') || body.roaring > 0) && assets.has(MOUTH_OPEN_HEAD_SPRITE);
  return { sprite: assets.get(open ? MOUTH_OPEN_HEAD_SPRITE : sprite), mirror: body.view > 0 !== body.layout.sideViewForRightTurns };
}

/**
 * Draws a ship's or object's art: its base image for this state (from its
 * layout in art.json, or the manifest sprite `base`), with its mounts
 * (thrusters, flames...) under or over it. Used by the game and ShipArt.
 */
export function drawLayoutArt(
  r: PixelRenderer,
  assets: Assets,
  layout: ArtLayout | undefined,
  base: string,
  x: number,
  y: number,
  angle: number,
  state: string,
  /** Recolour its team-colour parts for this team; null = its own colours (ships). */
  team: Team | null,
  time: number,
  alpha = 1,
  /** false = only the mounts (e.g. a laser, whose beam is drawn separately). */
  drawBase = true,
  /** Draw it this much bigger, mounts included (a tier using a smaller tier's art, see tierArt). */
  scale = 1,
  /** Ships: banked and pitched (radians) as a 3D hull (engine/tilt.ts, shape from layout.volume), parts following; light = shading stepped to its palette. */
  tilt?: { bank: number; pitch: number; light: boolean; step?: number },
  /** Drawn over the hull, under its front parts (damage marks): gets the hull image as drawn flat, `spot` (moves a point with a banking hull) and the drawn size. */
  decor?: (hull: Sprite, spot: (x: number, y: number) => { x: number; y: number }, scale: number, tilt?: DecorTilt) => void,
  /** A white hit flash over the hull (0–1; CONFIG.hitFlash). */
  flash = 0,
  /** Hue shift of the hull, 0–100 (rescue ships; engine/hue.ts). */
  hue = 0,
) {
  // Its own random number (r.seeded before the call), for parts that turn randomly; each part gets its own from it.
  const seed = r.takeSeed();
  const baseFile = layout?.base[state] ?? layout?.base.idle;
  const mounts = layout?.mounts ?? [];
  let baseSprite = teamSprite(assets, baseFile ? fileSprite(baseFile) : base, team);
  // A hand-drawn small version for the detail steps ("ship.fighter.t7.d1" = one step smaller),
  // used instead of the automatic shrunk copy (normal image only, not a per-state one).
  let baseScale = scale;
  const small = `${base}.d${detailSteps}`;
  if (detailSteps > 0 && !baseFile && assets.has(small)) {
    baseSprite = teamSprite(assets, small, team);
    baseScale = scale * CONFIG.tiers.sizePerTier ** detailSteps;
  }
  if (hue) baseSprite = hueShifted(baseSprite, hue / 100);
  // Banked and pitched: a tilted copy of the hull, and the parts moved with it.
  const flat = baseSprite;
  const shape = layout?.volume ?? DEFAULT_VOLUME;
  if (tilt) baseSprite = tiltedSprite(baseSprite, shape, tilt.bank, tilt.pitch, tilt.light, tilt.step);
  // Parts follow the hull as drawn (snapped to its step; flat if its picture wasn't ready this frame).
  const tilted = tilt && baseSprite !== flat;
  const spot = (mx: number, my: number) =>
    tilted ? tiltedSpot(flat, shape, mx, my, snapTilt(tilt.bank, tilt.step), snapTilt(tilt.pitch, tilt.step)) : { x: mx, y: my };
  // Art too big for RotSprite is drawn as in Grid, mounts too, so they stay put on it.
  const mode = r.rotation;
  if (mode === 'rotsprite' && !r.rotSpriteFits(baseSprite)) r.rotation = 'grid';
  const drawMounts = (behind: boolean) => {
    mounts.forEach((m, i) => {
      const file = m.images[state];
      if (!file || m.behind !== behind) return;
      let sprite = teamSprite(assets, fileSprite(file), team);
      if (m.hue) sprite = hueShifted(sprite, m.hue / 100);
      const p = spot(m.x, m.y);
      r.seeded(seed + 1 + i).drawAttached(sprite, x, y, angle, p.x * scale, p.y * scale, (m.angle * Math.PI) / 180, time, alpha, m.scale * scale, m.flipX, m.flipY);
    });
  };
  try {
    drawMounts(true);
    if (drawBase) r.seeded(seed).drawRotated(baseSprite, x, y, angle, time, alpha, baseScale);
    // Not on the detail steps' small versions (too small to see).
    if (decor && drawBase && detailSteps === 0)
      decor(flat, spot, baseScale, tilted ? { bank: snapTilt(tilt.bank, tilt.step), pitch: snapTilt(tilt.pitch, tilt.step), step: tilt.step, shape } : undefined);
    // Hit: the hull's white silhouette over it, fading.
    if (flash > 0 && drawBase) r.seeded(seed).drawRotated(silhouette(baseSprite, '#ffffff'), x, y, angle, time, flash, baseScale);
    drawMounts(false);
  } finally {
    r.rotation = mode;
  }
}

/**
 * If (x, y) is off-screen, draw `sprite` near the screen edge (its middle `insetPx` screen pixels in),
 * in the direction of (x, y); `rotate` turns it to point there (arrows; dots don't turn).
 */
function drawEdgeArrow(r: PixelRenderer, sprite: Sprite, x: number, y: number, time: number, alpha = 1, insetPx = CONFIG.edgeMarkers.arrowInset, rotate = true, scale = 1) {
  const v = r.view;
  if (x >= v.x && x <= v.x + v.w && y >= v.y && y <= v.y + v.h) return;
  // Inset in game pixels, so the marker stays on screen at any zoom.
  const inset = insetPx / r.worldScale;
  const cx = v.x + v.w / 2;
  const cy = v.y + v.h / 2;
  const dx = x - cx;
  const dy = y - cy;
  // Shrink the direction until it touches the (slightly inset) screen edge.
  const k = Math.min((v.w / 2 - inset) / Math.abs(dx || 1e-6), (v.h / 2 - inset) / Math.abs(dy || 1e-6));
  r.drawSprite(sprite, cx + dx * k, cy + dy * k, rotate ? Math.atan2(dy, dx) : 0, time, alpha, true, scale);
}

/** The animation time that shows a meter sprite's frame for `fraction` (0 = first frame, 1 = last). */
function meterTime(sprite: Sprite, fraction: number) {
  if (sprite.fps <= 0) return 0;
  const last = sprite.frames.length - 1;
  return (Math.round(fraction * last) + 0.5) / sprite.fps;
}

/** Glitched copies of sprites (sensor glitch), by sprite and glitch: made once, dropped when there are many. */
const glitchCache = new Map<string, Sprite>();
const glitchIds = new WeakMap<Sprite, number>();
let nextGlitchId = 1;

/**
 * A sensor glitch look of a sprite's first frame (CONFIG.leviathan.sensorGlitch): bands of rows
 * jump sideways, and red and cyan copies split off to each side (colour fringes). The same `seed`
 * gives the same picture, so a glitch holds still for its tenth of a second.
 */
export function glitchedSprite(sprite: Sprite, seed: number): Sprite {
  const G = CONFIG.leviathan.sensorGlitch;
  let id = glitchIds.get(sprite);
  if (!id) glitchIds.set(sprite, (id = nextGlitchId++));
  const key = `${id}|${seed}`;
  const cached = glitchCache.get(key);
  if (cached) return cached;
  const f = sprite.frames[0];
  const pad = G.glitchShift + G.glitchFringe;
  const w = f.w + pad * 2;
  const h = f.h;
  const rand = glitchRandom(seed);
  // The rows, shifted in bands.
  const rows = document.createElement('canvas');
  rows.width = w;
  rows.height = h;
  const rc = rows.getContext('2d')!;
  let shift = 0;
  for (let y = 0; y < h; y++) {
    if (y === 0 || rand() < 0.3) shift = rand() < 0.5 ? 0 : Math.round((rand() * 2 - 1) * G.glitchShift);
    rc.drawImage(f.image, f.sx, f.sy + y, f.w, 1, pad + shift, y, f.w, 1);
  }
  // Colour fringes: a red copy to one side and a cyan copy to the other, under the picture.
  const tinted = (color: string) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const cc = c.getContext('2d')!;
    cc.drawImage(rows, 0, 0);
    cc.globalCompositeOperation = 'source-in';
    cc.fillStyle = color;
    cc.fillRect(0, 0, w, h);
    return c;
  };
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const oc = out.getContext('2d')!;
  oc.globalAlpha = 0.8;
  oc.drawImage(tinted('#ff3040'), -G.glitchFringe, 0);
  oc.globalCompositeOperation = 'lighter';
  oc.drawImage(tinted('#30e0ff'), G.glitchFringe, 0);
  oc.globalCompositeOperation = 'source-over';
  oc.globalAlpha = 1;
  oc.drawImage(rows, 0, 0);
  const glitched: Sprite = { ...sprite, frames: [{ image: out, sx: 0, sy: 0, w, h }], anchorX: sprite.anchorX + pad, anchorY: sprite.anchorY, glow: undefined };
  if (glitchCache.size > 64) glitchCache.clear();
  glitchCache.set(key, glitched);
  return glitched;
}

/** A gun's image, hue-shifted if it has one (Gun.hue). */
export function gunSprite(assets: Assets, g: { image?: string; hue?: number }): Sprite {
  const sprite = assets.get(fileSprite(g.image!));
  return g.hue ? hueShifted(sprite, g.hue / 100) : sprite;
}

/** How strong a ship's white hit flash is now (0–1, fading out; CONFIG.hitFlash). */
function hitFlashOf(s: Ship) {
  const F = CONFIG.hitFlash;
  return s.hitFlash ? F.strength * Math.min(1, s.hitFlash / F.time) : 0;
}
