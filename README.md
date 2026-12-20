# GRAVITY CORE / نواة الجاذبية

Arabic-first gravity-flip 2D browser platformer. Run, jump, dash, flip gravity
to walk on the ceiling, collect every energy core, and escape the facility.

**Play:** open `index.html` in any browser — one self-contained file, no build
step, no server, no install. Keyboard + touch + gamepad controls, Arabic/English toggle
(RTL by default).

## What's in the game

- **5 levels** — Warm-Up, The Broken Hall, Reactor Heart, Neon Shafts, The Core
  Chamber — 28 energy cores in total
- **Gravity flip** on the ground or once mid-air, variable-height jump with
  coyote time and jump buffering, air dash with cooldown
- **Hazards:** spike strips, patrol drones that track you with their eye,
  timed lasers with warning phase, moving platforms, checkpoints
- **Progression that persists** (localStorage): cleared levels, 1–3 star rating
  per level (15 stars total, based on deaths + par time), best full-run time,
  language and sound preferences
- **Procedural audio:** WebAudio sound effects and a synth music loop, no audio
  files; mute with `M`
- **Accessibility:** screen-reader announcements (level, cores, portal, death),
  reduced-motion mode (respects `prefers-reduced-motion`, toggle persisted —
  no screen shake/flash, quarter particles), flip-availability HUD pip,
  focus-managed menus, gamepad support (stick/d-pad, A jump, B/X flip,
  RB/RT dash, Start pause, Back restart)
- Responsive canvas (DPR-aware), mobile touch controls, pause on tab switch

## Controls

| Action | Keys |
|---|---|
| Move | ← → or A/D |
| Jump | Space / ↑ / W |
| Flip gravity | F / E / ↓ / S |
| Dash | Shift / J / K |
| Restart level | R |
| Pause | P / Esc |
| Sound | M |
| Gamepad | Stick/d-pad move · A jump · B/X flip · RB/RT dash · Start pause |

## How it was built

Single self-contained HTML file (~64 KB): canvas rendering, hand-tuned physics
at a fixed 120 Hz timestep, hand-designed levels, procedural WebAudio.

AI tools/models used: Muse (Percy) for game code, level design,
Arabic/English UI copy, and audit verification; human direction, playtesting
and final decisions by Salah Ibrahim. Level beatability and gameplay logic are
verified by a headless test suite (112 checks, including an A* search over the
real physics proving every level can be completed).

Starfield Ultimate AI Game Hackathon entry. Deadline 31 Jan 2027 23:59 CET.
