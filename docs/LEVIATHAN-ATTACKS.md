# Leviathan attacks (plan, agreed 2026-11-19)

The user's spec, with their answers to the open questions. Numbers are starting points for tuning.

## Phase 1: free swimming, body hits, health, hurts everyone
- Nothing moves it: no ship pushing, Repulse, Gravity Well, Scramble or Force Wall blocking. It always swims its own path.
- **Freeze slows it** (does not stop it).
- Every body piece hits: a ship touching any piece takes damage (share of its max health, like the beam) and is knocked away; a short cooldown per ship between hits.
- Health × 5.
- It hurts enemy ships too (body hits, beam, balls, blood). **One-way:** enemy ships ignore it and keep attacking you.

## Phase 2: ram (upgrade of its lunge)
Warning (slows, head pulls back, flash, roar) → fast straight charge at where your fleet was → wide recovery turn. Head does extra damage and knockback while ramming. Never during the beam.

## Phase 3: energy balls
Every 6 s of combat (your flagship in range) a crackling ball (about the charge ball's size) spawns from its body and drifts toward your fleet with some wander, slower than your ships. Every 2 s it pulses (tell, then ring) damaging every ship in a small area. Max 10; invulnerable; **your shots pass through them**; they vanish when the Leviathan dies.

## Phase 4: wounds (every 1/20 of its health)
From the point of that hit: a burst of glowing purple blood shots in all directions (damage) and 15–20 parasites. Hits on the head or tail give blood but no parasites. Hit flash: **a small flash on every hit**, and at each wound **a big flash rippling weaker into the neighbouring pieces**.

## Phase 5: parasites
About half a T1 ship; weak, can be shot like normal enemies. They latch onto your ships; each latched one slows your whole fleet (capped). Dash shakes them loose. **At most 80 alive** at once.

## Art
All new Leviathan effects are **purple** placeholders (flat style), listed in ShipArt Effects.

## Release notes held back while it was secret (2026-11-20 to 11-22; revealed 2026-11-22 with a summary in CHANGELOG.md, these kept as history)

The user wants their teammate to meet the Leviathan by surprise, like a player. These changelog
lines were taken out before the push of 2026-11-20 (the Discord post would have shown them). Put
them back (or a summary) when the user reveals it:

- The Leviathan shows its battle damage: shots tear and burn its flesh, every wound leaves a glowing gash ringed with charred flesh, and it drips purple blood as it weakens.
- The Leviathan's warning words now type out in a pixel font, part of the picture like everything else.
- The Leviathan roars, mouth open, as it first comes into view and now and then during the fight, and it catches up fast if you try to leave it behind.
- From wave 30, a Leviathan can now come for you: the chance grows each wave until it appears. Watch the sky: it announces itself.
- The Leviathan's death is now a spectacle: time slows as the final blow lands, then purple explosions tear along its body with pulses of light and shockwaves.
- While a Leviathan is on the field, the camera pulls back so the whole fight fits on screen.
- The Leviathan (test key B) now fights: its body knocks ships aside and hurts them, it rams your fleet after a roar, it lets go of crackling energy balls that drift after you and pulse, and every heavy wound sprays glowing blood and parasites that latch onto your ships and slow your fleet (dash to shake them off). Hit its head or tail for blood without parasites.
- The Leviathan is tougher, can't be pushed around or stopped (Freeze only slows it), and hurts enemy ships too.
- The Leviathan's beam and charge ball (test keys B and N) now have a soft blue glow.
- The Leviathan (test key B) now has fins that flow and trail behind it as it swims.
- First look at the Leviathan, a giant space serpent boss whose body curls and follows its head, which turns sideways and opens its jaws as it turns. For now it only appears with the test key B, circles you and lunges, and can be shot anywhere along its body (one health bar at the top of the screen); it doesn't attack yet.
