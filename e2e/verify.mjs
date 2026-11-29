// Lumina Drift — Playwright click-verification (per playwright-e2e skill).
// Serves the game locally, plays Level 1 with scripted keys, checks phase shift,
// shard collection, death/respawn, level completion, console errors and FPS.
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:8931/?noshadow';
const LEVEL = parseInt(process.env.LEVEL || '0', 10); // 0-based level to playtest
// Bot wall-clock budget: long levels need more game time at sandbox FPS.
// Default scales with the level's par time (6s wall per 1s par, min 150s).
const BOT_MS_ENV = parseInt(process.env.BOT_MS || '0', 10);
const errors = [];
let failures = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
  if (!ok) failures++;
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
check('menu visible', await page.locator('#menu').isVisible());
check('title text', (await page.locator('h1.title').textContent())?.includes('LUMINA'));
await page.screenshot({ path: 'e2e/shot-menu.png' });

// Start the level under test (0 = click Play for level 1, else jump straight in)
if (LEVEL === 0) {
  await page.locator('#btn-play').click();
} else {
  await page.evaluate((n) => window.__lumina.startLevel(n), LEVEL);
}
await page.waitForTimeout(1200);
check(`state playing after start (level ${LEVEL + 1})`, (await page.evaluate(() => window.__lumina.state)) === 'playing');
await page.screenshot({ path: 'e2e/shot-play-start.png' });

// FPS over 4s while idle in play
const fps = await page.evaluate(() => new Promise((res) => {
  let n = 0; const t0 = performance.now();
  const tick = () => { n++; if (performance.now() - t0 < 4000) requestAnimationFrame(tick); else res(n / 4); };
  requestAnimationFrame(tick);
}));
console.log(`INFO  FPS (software rendering in sandbox): ${fps.toFixed(1)}`);
check('renders frames', fps > 1); // sandbox uses SwiftShader; real GPUs run this scene at 60

// Phase shift: E toggles to dark, E back to light
await page.keyboard.press('KeyE');
await page.waitForTimeout(300);
check('phase flips to dark', (await page.evaluate(() => window.__lumina.phase)) === 'dark');
await page.keyboard.press('KeyE');
await page.waitForTimeout(300);
check('phase flips back to light', (await page.evaluate(() => window.__lumina.phase)) === 'light');

// Play the level with an edge-aware steering bot: steer toward the nearest
// platform ahead, stop at the edge until aligned, then hop from the edge.
// Poll state; stop on complete/timeout.
let result = { state: '', shards: 0, deaths: 0, pos: null };
const par = await page.evaluate(() => window.__lumina.levelData().par);
const BOT_MS = BOT_MS_ENV || Math.min(420000, Math.max(150000, par * 6000));
console.log(`INFO  bot budget ${BOT_MS / 1000}s (par ${par}s)`);
const t0 = Date.now();
let steering = null; // 'KeyA' | 'KeyD' | null
let forward = false;
let coyoteUsed = false; // one coyote jump per fall (repeat presses chop the jump via the keyup cut)
let shiftedThisJump = false; // one mid-air phase shift per jump
let lastDeaths = 0;
async function setKey(code, down) {
  if (code === 'KeyW') {
    if (down !== forward) { forward ? await page.keyboard.up('KeyW') : await page.keyboard.down('KeyW'); forward = down; }
  } else {
    if (down && steering !== code) {
      if (steering) await page.keyboard.up(steering);
      await page.keyboard.down(code); steering = code;
    } else if (!down && steering === code) {
      await page.keyboard.up(code); steering = null;
    }
  }
}
while (Date.now() - t0 < BOT_MS) {
  const snap = await page.evaluate(() => {
    const L = window.__lumina.levelData();
    const pos = window.__lumina.playerPos();
    // nearest platform ahead by LIVE position (movers move), not impossibly high
    let target = null;
    for (const p of window.__lumina.platforms()) {
      if (p.z < pos.z - 1 && p.top - pos.y <= 3.0) {
        if (!target || p.z > target.z) target = p;
      }
    }
    return {
      state: window.__lumina.state,
      shards: window.__lumina.shards,
      deaths: window.__lumina.deaths,
      pos,
      grounded: window.__lumina.grounded,
      vy: window.__lumina.vy,
      vz: window.__lumina.vz,
      phase: window.__lumina.phase,
      ground: window.__lumina.groundPlat(),
      target,
      goalX: L.goal[0],
      spikes: L.spikes || [],
      springs: L.springs || [],
    };
  });
  result = snap;
  if (snap.state === 'complete') break;
  if (snap.state !== 'playing') break;
  if (process.env.DEATH_LOG && snap.deaths > lastDeaths) {
    console.log(`DEATH ${snap.deaths} at (${snap.pos.x.toFixed(1)}, ${snap.pos.y.toFixed(1)}, ${snap.pos.z.toFixed(1)}) phase=${snap.phase} shards=${snap.shards}`);
    lastDeaths = snap.deaths;
  }
  if (snap.grounded) { coyoteUsed = false; shiftedThisJump = false; } // back on the ground: coyote jump available again
  const targetX = snap.target ? snap.target.x : snap.goalX;
  const targetT = snap.target ? snap.target.t : 'solid';
  const dx = targetX - snap.pos.x;
  const aligned = Math.abs(dx) <= 0.9;
  const edgeDist = snap.ground ? snap.pos.z - (snap.ground.z - snap.ground.d / 2) : 99;
  const phaseMismatch = (targetT === 'light' && snap.phase === 'dark')
    || (targetT === 'dark' && snap.phase === 'light');
  // Mover target swung far from its base: wait at the base line, don't chase.
  // Threshold is tight (1.0): near the base the mover is at its turning
  // point (slow), so the jump lands where the mover still is.
  const moverOff = snap.target && snap.target.t === 'move' &&
    (Math.abs(snap.target.x - snap.target.baseX) > 1.0 ||
     Math.abs(snap.target.z - snap.target.baseZ) > 1.0);
  if (moverOff) {
    await setKey('KeyW', false);
    const bx = snap.target.baseX - snap.pos.x;
    if (bx > 0.5) await setKey('KeyD', true);
    else if (bx < -0.5) await setKey('KeyA', true);
    else { await setKey('KeyA', false); await setKey('KeyD', false); }
    await page.waitForTimeout(80);
    continue;
  }
  // Gap from the ground platform's far edge to the target's near edge (live).
  // If it's beyond jump range, don't run off — wait for the mover to come close.
  const gapZ = snap.target && snap.ground
    ? (snap.ground.z - snap.ground.d / 2) - (snap.target.z + snap.target.d / 2)
    : 0;
  // Spike strip ahead on the current line: hop over it.
  const spikeAhead = snap.grounded && (snap.spikes || []).some((s) =>
    Math.abs(s.x - snap.pos.x) < s.w / 2 + 0.3 &&
    snap.pos.z - s.z > -0.5 && snap.pos.z - s.z < 2.0);
  if (spikeAhead) await page.keyboard.press('Space');
  if (!snap.grounded) {
    // mid-air: steer toward the target, keep forward held; ONE coyote jump
    // if lined up just after leaving an edge (vy near 0, not yet falling fast).
    // Shift phase mid-air when the target platform lives in the other phase
    // (shifting while standing on a phase platform would drop you).
    await setKey('KeyW', true);
    if (dx > 0.7) await setKey('KeyD', true);
    else if (dx < -0.7) await setKey('KeyA', true);
    else { await setKey('KeyA', false); await setKey('KeyD', false); }
    if (phaseMismatch && !shiftedThisJump) {
      await page.keyboard.press('KeyE');
      shiftedThisJump = true;
    }
    if (!coyoteUsed && Math.abs(dx) < 1.2 && snap.vy < 1 && snap.vy > -6) {
      await page.keyboard.press('Space');
      coyoteUsed = true;
    }
  } else if (!aligned) {
    // not lined up: stop well before the edge rather than running off
    await setKey('KeyW', edgeDist > 3.0);
    await setKey(dx > 0 ? 'KeyD' : 'KeyA', true);
  } else {
    await setKey('KeyW', gapZ <= 4.5);
    await setKey('KeyA', false);
    await setKey('KeyD', false);
    // A spring pad just ahead: do NOT jump — run into it and let it launch you.
    // (Jumping over the pad skips the launch and strands you short of the goal.)
    const springAhead = (snap.springs || []).some((s) =>
      Math.abs(s.x - snap.pos.x) < 1.2 && Math.abs(s.y - snap.pos.y) < 1.0 &&
      snap.pos.z - s.z > -0.5 && snap.pos.z - s.z < 2.0);
    // Smart jump: hop so the landing lands near the target's center
    // (full hop ≈ 6 units), not just at the edge — jumping at the edge
    // overshoots short gaps and lands past small platforms.
    // Only jump once running forward at speed: jumping straight after
    // strafing in place goes nowhere and strands you mid-gap.
    // Fall back to jumping at the very edge so the player never runs off.
    const idealJumpZ = snap.target ? snap.target.z + 6.0 : -Infinity;
    const hasSpeed = snap.vz < -3;
    if (!springAhead && gapZ <= 4.5 && hasSpeed && (snap.pos.z <= idealJumpZ || edgeDist < 0.8)) {
      await page.keyboard.press('Space');
    }
  }
  await page.waitForTimeout(80);
}
await setKey('KeyW', false);
await setKey('KeyA', false);
await setKey('KeyD', false);
console.log(`INFO  level ${LEVEL + 1} bot: state=${result.state} shards=${result.shards} deaths=${result.deaths} pos=${JSON.stringify(result.pos)}`);
await page.screenshot({ path: 'e2e/shot-level-end.png' });
check(`level ${LEVEL + 1} completable by scripted play`, result.state === 'complete', `shards=${result.shards} deaths=${result.deaths}`);
check('at least 1 shard collected on the way', result.shards >= 1, `shards=${result.shards}`);

// Level-complete overlay visible, Next button works → next level loads
// (on the final level, the game-complete screen shows instead)
if (result.state === 'complete' && LEVEL < 11) {
  check('complete overlay visible', await page.locator('#level-complete').isVisible());
  await page.getByRole('button', { name: 'Next level' }).click();
  await page.waitForTimeout(800);
  const lvl = await page.evaluate(() => ({ state: window.__lumina.state, level: window.__lumina.level }));
  check(`next level starts (level ${LEVEL + 2})`, lvl.state === 'playing' && lvl.level === LEVEL + 1, JSON.stringify(lvl));
  await page.screenshot({ path: 'e2e/shot-level2.png' });

  // Pause / resume
  await page.keyboard.press('KeyP');
  await page.waitForTimeout(300);
  check('pause works', (await page.evaluate(() => window.__lumina.state)) === 'paused');
  await page.keyboard.press('KeyP');
  await page.waitForTimeout(300);
  check('resume works', (await page.evaluate(() => window.__lumina.state)) === 'playing');

  // Death/respawn: walk off the start platform backwards into the void.
  // (Sandbox runs in slow motion, so poll until the fall registers.)
  await page.keyboard.down('KeyS');
  let d = { deaths: 0, state: '' };
  const d0 = Date.now();
  while (Date.now() - d0 < 12000) {
    d = await page.evaluate(() => ({ deaths: window.__lumina.deaths, state: window.__lumina.state }));
    if (d.deaths >= 1) break;
    await page.waitForTimeout(300);
  }
  await page.keyboard.up('KeyS');
  check('falling into void counts a death and respawns in play', d.deaths >= 1 && d.state === 'playing', JSON.stringify(d));

  // Restart key
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(400);
  const r = await page.evaluate(() => ({ state: window.__lumina.state, time: window.__lumina.time }));
  check('R restarts level (timer reset)', r.state === 'playing' && r.time < 2, JSON.stringify(r));
}
if (result.state === 'complete' && LEVEL === 11) {
  await page.waitForTimeout(1200);
  check('game-complete screen shows after final level',
    await page.locator('#game-complete').isVisible());
  await page.screenshot({ path: 'e2e/shot-game-complete.png' });
}

check('zero console/page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
await browser.close();
console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
