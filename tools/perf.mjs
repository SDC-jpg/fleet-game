// Performance test (dev server must be running): how much each visual setting costs.
//
// It builds ONE busy scene with the test keys (repeatable randomness, level-ups skipped), then
// switches the settings live, one at a time, back and forth: settle, measure, switch back,
// measure the baseline again..., for several rounds. Every setting sees the same battle, so the
// comparison is fair even though the battle changes as it goes. Measured per slice: drawing time
// per frame and game-rules time per step (engine/loop.ts loopStats, read through the dev-only
// window.__fleet), and frames per second.
//
// The container has no graphics card: Chromium draws in software (WebGL too), so absolute
// numbers are far from a real phone's, and the CRT effect (a WebGL shader) costs much more here
// than on a phone's graphics chip. Compare settings against the baseline, not raw FPS.
//
//   node tools/perf.mjs [--size 844x390] [--dpr 3] [--throttle 4] [--scene battle|leviathan]
//                       [--base crt-off] [--only glow-off,res-medium] [--rounds 3] [--settle 1] [--slice 2.5] [--out file.json]
// --base: settings kept on for the whole test (e.g. crt-off, so the CRT doesn't hide the others).

import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const [width, height] = arg('size', '1280x720').split('x').map(Number);
const dpr = Number(arg('dpr', 1));
const throttle = Number(arg('throttle', 1));
const scene = arg('scene', 'battle');
const rounds = Number(arg('rounds', 3));
const settle = Number(arg('settle', 1));
const slice = Number(arg('slice', 2.5));
const baseSettings = arg('base', '').split(',').filter(Boolean);
const url = arg('url', 'http://localhost:5173/');

/** Each setting: [switch to it, switch back] (run in the page with f = window.__fleet). */
const SETTINGS = {
  'crt-off': ['f => f.screenEffect.setEnabled(false)', 'f => f.screenEffect.setEnabled(true)'],
  'crt-hud-on': ['f => f.screenEffect.set({ hud: true })', 'f => f.screenEffect.set({ hud: false })'],
  '3d-off': ['f => f.game.setVolume3d(false)', 'f => f.game.setVolume3d(true)'],
  'glow-off': ['f => { f.game.renderer.glow.enabled = false; }', 'f => { f.game.renderer.glow.enabled = true; }'],
  'damage-off': ['f => { f.CONFIG.damage.enabled = false; }', 'f => { f.CONFIG.damage.enabled = true; }'],
  'particles-off': ['f => { f.__maxP ??= f.CONFIG.particles.max; f.CONFIG.particles.max = 0; }', 'f => { f.CONFIG.particles.max = f.__maxP; }'],
  rotsprite: ["f => { f.game.renderer.rotation = 'rotsprite'; }", "f => { f.game.renderer.rotation = 'grid'; }"],
  hires: ["f => { f.game.renderer.rotation = 'hires'; }", "f => { f.game.renderer.rotation = 'grid'; }"],
  'res-medium': ["f => f.game.setRenderResolution('medium')", "f => f.game.setRenderResolution('full')"],
  'res-low': ["f => f.game.setRenderResolution('low')", "f => f.game.setRenderResolution('full')"],
  'crt-half': ["f => f.game.setCrtResolution('half')", "f => f.game.setCrtResolution('full')"],
};
const only = arg('only', '').split(',').filter(Boolean);
const tested = Object.keys(SETTINGS).filter(
  (k) => !baseSettings.includes(k) && !((k === 'crt-hud-on' || k === 'crt-half') && baseSettings.includes('crt-off')) && (!only.length || only.includes(k)),
);

/** Test keys that build each scene (after G = invincible and Q = auto-fire). */
const SCENES = {
  battle: ['BracketRight', 'BracketRight', 'KeyH', 'KeyV', 'KeyE', 'KeyV'],
  leviathan: ['BracketRight', 'Shift+KeyB', 'KeyV'],
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium', args: ['--no-sandbox'] });
const slices = { baseline: [] };
for (const k of tested) slices[k] = [];
try {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`page error: ${e.message}`));
  await page.addInitScript(() => {
    let a = 12345;
    Math.random = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    try {
      localStorage.clear();
    } catch {}
    setInterval(() => {
      const g = window.__fleet?.game;
      if (g?.state?.cards) g.skipCards();
    }, 50);
  });
  if (throttle > 1) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  }
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.__fleet?.game, null, { timeout: 30000 });
  await page.mouse.move(width / 2 + 150, height / 2);
  for (const b of baseSettings) await page.evaluate(`(${SETTINGS[b][0]})(window.__fleet)`);
  await page.keyboard.press('KeyG');
  await page.keyboard.press('KeyQ');
  for (const key of SCENES[scene]) {
    await page.keyboard.press(key);
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(3000);

  /** One measured slice of the current settings. */
  const measure = async () => {
    await page.waitForTimeout(settle * 1000);
    await page.evaluate(() => Object.assign(window.__fleet.loopStats, { updateMs: 0, steps: 0, renderMs: 0, frames: 0 }));
    const t0 = Date.now();
    await page.waitForTimeout(slice * 1000);
    const wall = (Date.now() - t0) / 1000;
    return page.evaluate((wall) => {
      const f = window.__fleet;
      const s = f.loopStats;
      const st = f.game.state;
      return {
        fps: s.frames / wall,
        draw: s.renderMs / Math.max(1, s.frames),
        rules: s.updateMs / Math.max(1, s.steps),
        ships: st.ships.filter((x) => !x.dead).length,
      };
    }, wall);
  };

  for (let r = 0; r < rounds; r++) {
    for (const k of tested) {
      slices.baseline.push(await measure());
      await page.evaluate(`(${SETTINGS[k][0]})(window.__fleet)`);
      slices[k].push(await measure());
      await page.evaluate(`(${SETTINGS[k][1]})(window.__fleet)`);
    }
    process.stdout.write(`round ${r + 1}/${rounds} done\n`);
  }
  await ctx.close();
} finally {
  await browser.close();
}

const avg = (list, k) => list.reduce((s, x) => s + x[k], 0) / list.length;
const base = { fps: avg(slices.baseline, 'fps'), draw: avg(slices.baseline, 'draw'), rules: avg(slices.baseline, 'rules'), ships: avg(slices.baseline, 'ships') };
console.log(
  `\n${scene}, ${width}x${height} @${dpr}x, CPU ×${throttle}${baseSettings.length ? `, all with ${baseSettings.join(', ')}` : ''}; ${rounds} rounds, ~${Math.round(base.ships)} ships`,
);
console.log(`baseline        fps ${base.fps.toFixed(1).padStart(5)} | draw ${base.draw.toFixed(1).padStart(6)} ms/frame | rules ${base.rules.toFixed(2)} ms/step`);
const rows = [];
for (const k of tested) {
  const l = slices[k];
  const row = { setting: k, fps: avg(l, 'fps'), draw: avg(l, 'draw'), rules: avg(l, 'rules') };
  rows.push(row);
  const d = ((row.draw - base.draw) / base.draw) * 100;
  const f = ((row.fps - base.fps) / base.fps) * 100;
  console.log(
    `${k.padEnd(15)} fps ${row.fps.toFixed(1).padStart(5)} | draw ${row.draw.toFixed(1).padStart(6)} ms/frame | ${d >= 0 ? '+' : ''}${d.toFixed(0)}% drawing, ${f >= 0 ? '+' : ''}${f.toFixed(0)}% fps`,
  );
}
const out = arg('out', '');
if (out) writeFileSync(out, JSON.stringify({ scene, width, height, dpr, throttle, baseSettings, rounds, base, rows, slices }, null, 2));
