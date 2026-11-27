# Distress beacons and rescues (plan agreed 2026-11-22; Allies come after)

## The user's choices (2026-11-22)
1. A rescue target destroyed: the card shows "SIGNAL LOST" for a moment and goes; nothing gained.
   No time limit (an ignored beacon's attackers destroy it in the end).
2. A successful rescue: the rescued ship/fleet joins a **saved ally pool** (for the Allies system,
   later) and, for now, also gives a **guaranteed item**.
3. Warp: once the target is out of combat (a short calm with no damage), its warp drive charges
   (8 s); while charging, each hit **adds to the remaining charge time** (the bar shrinks).
4. Beacons from wave 8, about 15% per wave, at most one at a time (tune with bots).
5. Commander portraits are **32×32 px** images, shown at true size inside a 1 px frame drawn by the
   card (52 px with the frame; the frame isn't part of the portrait).

## Beacons
- Rolled at wave start: from `fromWave` 8, chance `chance` 0.15; not on Leviathan waves (elite and
  swarm waves allowed since 2026-11-26), never while one is active or due, or right after one.
- Arrives `delay` 3–6 s into the wave (`state.rescueIn`), once the fighting is on; it comes even if the
  wave is already cleared, but not while a Leviathan comes or fights (the user, 2026-11-26).
- Which ally (2026-11-26, the user): one that suits the wave (`CONFIG.rescue.power`). A fight ally's
  power = its ships' fleet value (T1 = 1, T2 = 12…), Power × counted as Power×^1.2, +15% per skill;
  it fits waves whose enemy fleet value × 0.5…2 contains that power. Repair and supply allies have
  wave limits set by hand in ShipArt (empty = no limit). If none fits, the nearest one comes.
  ShipArt shows each ally's power and waves. Later: allies already rescued can still be called at
  any wave (their health follows the wave, their damage doesn't).
- Placed `distance` 2.5 × the spawn distance away in any direction, so you have to go there on purpose.
- Ignorable: its first attackers (`Ship.rescueAttacker`) go only for it, like raiders, and warp away
  with the raiders when it ends; a beacon never seen fades quietly after `beaconTime` 90 s. Marker: the elite marker treatment, green and
  blinking (on the spot), plus a green blinking edge arrow while off-screen.

## The rescue scene
- The rescue target (one ship or a small fleet from a rescue definition, at its tiers) with an enemy
  group attacking it (sized like that wave's enemy fleet).
- The target holds roughly in place, turning to shoot back weakly; enemies split their attention
  between it and the player.
- It's on the player's side but not the player's fleet: player shots and skills pass through it; it
  can't be recruited, merged or hijacked; not counted in fleet value, losses or score.
- Warp: out of combat (no damage for `calmTime` ~2 s) → the WARP bar appears and charges over
  `warpTime` 8 s; each hit while charging adds `hitDelay` ~0.5 s; a hit before charging restarts the
  calm. Charged: warp-out effect, it's gone.
- Success: card shows a blinking **RESCUE SUCCESSFUL** (success sound), the commander's thanks line,
  then the card fades after a few seconds. Rewards: ally pool + guaranteed item.
- Failure (all destroyed): "SIGNAL LOST", card fades, nothing gained.

## The card (bottom middle, just right of where the radar is or would be; the user's mockup)
- ~386×110 CSS px (as tall as the radar box, 220×110), 50% dark background like the radar.
- Portrait box top left (32×32 image, 1 px grey frame), commander name top, ship/fleet name and its
  category under it, a blinking "SOS" box top right, a big HP % and health bar, and under it
  "WARP" + progress bar while charging.
- Pixel font: the game's bitmap font (`ui.font.pixel`, art-swappable), at whole-number sizes
  (names 1×, the HP % larger).
- Frame, text and bar go green → yellow → red as health drops.
- Appears the first time the target is on screen.
- Hit glitch: the radar's row-shift + colour-fringe glitch, at most one short burst every ~1.5 s.

## Speech
- A speech bubble from the portrait. Line types: **intro** (shortly after the card appears),
  **help** (now and then, every 6–12 s), **critical** (first time below 25% health, then now and
  then), **thanks** (on success).
- Default line lists per type (extendable); each rescue has its own lists per type and a "use the
  default lines too" switch.

## Making rescues (ShipArt)
- New **Rescues** section: New rescue (from a default), Duplicate, Rename, Delete.
- Per rescue: commander name, portrait image, ship/fleet name, category (an extendable list:
  merchant freighter, mercenary fleet, diplomatic ship…), the four line lists + "use defaults".
- Its ships: add (from a default, or a copy of any existing player or enemy design), duplicate,
  remove; tier and formation place per ship. Each ship has its own design entry in art.json, edited
  with the usual ShipArt panels (image, guns, mounts/thrusters, hit shape, 3D volume).
- Saved in `public/assets/rescues.json` by ShipArt (the user's art: committed at push like art.json).
  The game picks a rescue at random per beacon (weights or wave ranges later).

## Build order
1. Rescue data + defaults + ShipArt Rescues section.
2. Beacons and the rescue scene in the game (rules, AI, warp, success/failure, rewards, ally pool save).
3. The card, speech bubble, colours, glitch, sounds (placeholders: portrait, SOS, success sound).
4. Bot runs to tune frequency and difficulty.

## Allies (after; the user's notes)
- Allies are ships/fleets the player can call to help for a limited time, from limited slots (2 at
  first) equipped from the pool of allies gained through rescues (maybe other ways later).
- Equipped allies shown in the bottom UI left of the radar, each tied to a key (1, 2, 3…) shown
  clearly, with the commander's portrait, ship/fleet name and category.
- An Allies panel to equip/unequip from the pool, with more information: what each ally does, how
  long they fight (if they do), what they deliver, etc.
