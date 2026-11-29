# Lumina Drift

A 3D light & dark puzzle-platformer built with Three.js for **OpenGame Jam #1**
(genre: Platformer).

You are **Lumen**, a little light-sprite drifting across the broken sky. Jump the
floating islands, gather the lost shards — and **shift phase**: golden islands
exist only in the Light, violet ones only in the Dark.

## Play

- **Live:** https://farhanstar89-glitch.github.io/lumina-drift/ (GitHub Pages)
- **Controls:** WASD / arrows to move · **Space** to jump (hold for higher) ·
  **E** / **Shift** to shift phase · **R** restart · **P** / **Esc** pause ·
  **M** mute
- **Goal:** 12 levels across 3 worlds (Dawn Meadows, Dusk Ruins, Midnight Sky).
  Collect all 3 shards per level, reach the golden ring, beat the par time for gold.

## Tech

- Three.js 0.180.0, vendored locally (`vendor/`) — the game draws its first frame
  with no server and no CDN.
- No build step: static files, `index.html` at the root.
- All sound is synthesised with the Web Audio API (`src/audio.js`).
- Fixed-timestep physics (60 Hz), coyote time + jump buffering, one-way
  platforms with a step-up assist, moving platforms, springs, spikes and
  checkpoints.
- E2E verification with Playwright: `node e2e/verify.mjs`
  (plays level 1 with scripted keys; `LEVEL=n` plays another level).

## Made for

OpenGame Jam #1 — https://opengame.io/jam — by `eonnie lanaa`.
