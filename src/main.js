// Lumina Drift — 3D light/dark puzzle-platformer (Three.js, no build step).
// Fixed-timestep physics (60 Hz), interpolated rendering, AABB platforming.
import * as THREE from 'three';
import { LEVELS, WORLDS } from './levels.js';
import { GameAudio } from './audio.js';

// ---------- constants ----------
const GRAVITY = 30;
const JUMP_VEL = 12;
const RUN_SPEED = 8.5;
const RUN_ACCEL = 60;
const AIR_ACCEL = 38;
const COYOTE = 0.12;
const JUMP_BUFFER = 0.12;
const PLAYER_HALF = 0.45;
const PLAYER_HEIGHT = 1.7;
const KILL_BELOW = 14; // fall this far under the lowest platform = death
const FIXED_DT = 1 / 60;

const SAVE_KEY = 'lumina-drift-save-v1';

// ---------- dom ----------
const $ = (id) => document.getElementById(id);
const canvas = $('game-canvas');
const hud = $('hud'), menuEl = $('menu'), pauseEl = $('pause-menu');
const completeEl = $('level-complete'), gameCompleteEl = $('game-complete');
const toastEl = $('toast');

let toastTimer = null;
function toast(msg, ms = 2600) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}
function fmtTime(t) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

// ---------- save ----------
function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (s && typeof s === 'object') return s;
  } catch { /* corrupted save: start fresh */ }
  return { unlocked: 0, best: {}, deaths: 0 };
}
function storeSave() { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); }
const save = loadSave();

// ---------- audio ----------
const audio = new GameAudio();
let muted = false;
function toggleMute() {
  muted = !muted;
  audio.setMuted(muted);
  toast(muted ? '🔇 Sound off' : '🔊 Sound on');
}

// ---------- three setup ----------
const NO_SHADOW = new URLSearchParams(location.search).has('noshadow');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = !NO_SHADOW;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8ec9ff);
scene.fog = new THREE.Fog(0xcfe4ff, 30, 90);

const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 300);
const CAM_OFFSET = new THREE.Vector3(0, 10.5, 13.5);
const CAM_LOOK = new THREE.Vector3(0, 0.5, -3.5);

const hemi = new THREE.HemisphereLight(0xffffff, 0x445566, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2cc, 1.6);
sun.position.set(12, 24, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -30; sun.shadow.camera.right = 30;
sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -40;
sun.shadow.camera.far = 80;
scene.add(sun);
const phaseLight = new THREE.PointLight(0xffd76a, 0, 40);
scene.add(phaseLight);

// ---------- helpers ----------
function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const haloTex = glowTexture();

// ---------- particles (single pooled THREE.Points) ----------
const P_MAX = 320;
const pGeo = new THREE.BufferGeometry();
const pPos = new Float32Array(P_MAX * 3);
const pCol = new Float32Array(P_MAX * 3);
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
const pMat = new THREE.PointsMaterial({
  size: 0.55, vertexColors: true, map: haloTex, transparent: true,
  depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
});
const points = new THREE.Points(pGeo, pMat);
points.frustumCulled = false;
scene.add(points);
const particles = [];
for (let i = 0; i < P_MAX; i++) {
  particles.push({ alive: false, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, r: 1, g: 1, b: 1 });
  pPos[i * 3 + 1] = -999;
}
let pCursor = 0;
function spawnParticles(x, y, z, n, color, speed = 4, up = 3, life = 0.7) {
  const c = new THREE.Color(color);
  for (let k = 0; k < n; k++) {
    const p = particles[pCursor];
    pCursor = (pCursor + 1) % P_MAX;
    p.alive = true;
    p.x = x; p.y = y; p.z = z;
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.4 + Math.random() * 0.8);
    p.vx = Math.cos(a) * s;
    p.vz = Math.sin(a) * s;
    p.vy = up * (0.4 + Math.random() * 0.9);
    p.life = p.max = life * (0.6 + Math.random() * 0.7);
    p.r = c.r; p.g = c.g; p.b = c.b;
  }
}
function updateParticles(dt) {
  for (let i = 0; i < P_MAX; i++) {
    const p = particles[i];
    if (!p.alive) continue;
    p.life -= dt;
    if (p.life <= 0) { p.alive = false; pPos[i * 3 + 1] = -999; continue; }
    p.vy -= 6 * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    const f = p.life / p.max;
    pPos[i * 3] = p.x; pPos[i * 3 + 1] = p.y; pPos[i * 3 + 2] = p.z;
    pCol[i * 3] = p.r * f; pCol[i * 3 + 1] = p.g * f; pCol[i * 3 + 2] = p.b * f;
  }
  pGeo.attributes.position.needsUpdate = true;
  pGeo.attributes.color.needsUpdate = true;
}

// ---------- game feel: screen shake, shockwave rings, flash, trails, combo ----------
// Screen shake: addShake(amp) on big events; decays in updateVisuals.
let shakeAmp = 0;
function addShake(a) { shakeAmp = Math.min(0.45, shakeAmp + a); }

// Shockwave rings: small pool of camera-facing rings, reused (no allocation).
const rings = [];
{
  const ringGeo = new THREE.RingGeometry(0.85, 1, 40);
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    m.visible = false;
    scene.add(m);
    rings.push({ mesh: m, t: 1, max: 6 });
  }
}
let ringCursor = 0;
function spawnRing(x, y, z, color, maxScale = 6) {
  const r = rings[ringCursor];
  ringCursor = (ringCursor + 1) % rings.length;
  r.mesh.position.set(x, y, z);
  r.mesh.material.color.setHex(color);
  r.mesh.scale.setScalar(0.6);
  r.mesh.material.opacity = 0.9;
  r.mesh.visible = true;
  r.t = 0; r.max = maxScale;
}
function updateRings(dt) {
  for (const r of rings) {
    if (!r.mesh.visible) continue;
    r.t += dt * 2.0;
    if (r.t >= 1) { r.mesh.visible = false; r.mesh.material.opacity = 0; continue; }
    r.mesh.quaternion.copy(camera.quaternion);
    r.mesh.scale.setScalar(0.6 + r.t * r.max);
    r.mesh.material.opacity = 0.9 * (1 - r.t);
  }
}

// Full-screen flash (death = red, goal = gold). DOM overlay, cheap.
let flashTimer = null;
function flash(color, peak = 0.35) {
  const el = $('flash');
  el.style.background = color;
  el.style.transition = 'none';
  el.style.opacity = String(peak);
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    el.style.transition = 'opacity 0.4s ease-out';
    el.style.opacity = '0';
  }, 40);
}

// Phase-shift trail: colored motes stream off Lumen for a beat after shifting.
let trailTimer = 0;
let trailAcc = 0;
const TRAIL_COLOR = { light: 0xffd76a, dark: 0xb78cff };

// Shard combo: shards collected within COMBO_WINDOW of each other chain up.
// Shown in the HUD; resets on death, on level start, or when the window lapses.
const COMBO_WINDOW = 4;
let combo = 0;
let comboTimer = 0;
function updateComboHud(pop = false) {
  const chip = $('combo-chip');
  if (combo >= 2) {
    chip.classList.remove('hidden');
    $('combo-count').textContent = `x${combo}`;
    if (pop) {
      chip.classList.remove('pop');
      void chip.offsetWidth; // restart the pop animation
      chip.classList.add('pop');
    }
  } else {
    chip.classList.add('hidden');
  }
}
function resetCombo() {
  combo = 0; comboTimer = 0;
  updateComboHud();
}

// ---------- level construction ----------
let levelGroup = null;      // THREE.Group of the current level
let colliders = [];         // { minX,maxX,minZ, top, mesh, plat, baseX, baseZ }
let shards = [];            // { mesh, x,y,z, phase, taken, spin }
let spikes = [];            // { x, y, z, w, d }
let springs = [];           // { x, y, z, mesh }
let checkpoints = [];       // { x, y, z, mesh, hit }
let goal = null;            // { x, y, z, mesh, ring }
let decor = [];             // decorative floating islands { mesh, baseY, phase }
let lowestY = 0;
let worldDef = WORLDS[0];

const boxGeoCache = new Map();
function boxGeo(w, h, d) {
  const key = `${w}|${h}|${d}`;
  if (!boxGeoCache.has(key)) boxGeoCache.set(key, new THREE.BoxGeometry(w, h, d));
  return boxGeoCache.get(key);
}
const matCache = new Map();
function mat(color, opts = {}) {
  const key = `${color}|${JSON.stringify(opts)}`;
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.05, ...opts }));
  }
  return matCache.get(key);
}

function disposeLevel() {
  if (!levelGroup) return;
  scene.remove(levelGroup);
  levelGroup.traverse((o) => {
    if (o.geometry && !boxGeoCache.has(o.geometry)) o.geometry.dispose?.();
  });
  levelGroup = null;
  colliders = []; shards = []; spikes = []; springs = []; checkpoints = []; goal = null; decor = [];
}

function buildLevel(idx) {
  disposeLevel();
  const L = LEVELS[idx];
  worldDef = WORLDS[L.world];
  levelGroup = new THREE.Group();
  scene.add(levelGroup);
  lowestY = Math.min(...L.plats.map((p) => p.y));

  // sky + fog per world (base palette; phase shift tints it)
  scene.background = new THREE.Color(worldDef.skyBottom);
  scene.fog.color.setHex(worldDef.fog);
  sun.color.setHex(0xfff2cc);
  sun.intensity = 1.6;
  hemi.intensity = 0.9;

  // decorative far islands + stars
  const decoGeo = new THREE.IcosahedronGeometry(1, 0);
  for (let i = 0; i < 16; i++) {
    const s = 2 + Math.random() * 5;
    const m = new THREE.Mesh(decoGeo, mat(worldDef.island, { flatShading: true }));
    const side = Math.random() < 0.5 ? -1 : 1;
    m.position.set(side * (16 + Math.random() * 26), -6 + Math.random() * 26, -8 - Math.random() * 55);
    m.scale.set(s, s * 0.55, s);
    m.rotation.y = Math.random() * Math.PI;
    m.castShadow = true; m.receiveShadow = true;
    levelGroup.add(m);
    decor.push({ mesh: m, baseY: m.position.y, phase: Math.random() * Math.PI * 2 });
  }
  if (L.world === 2) {
    const starGeo = new THREE.BufferGeometry();
    const starPos = new Float32Array(240 * 3);
    for (let i = 0; i < 240; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 160;
      starPos[i * 3 + 1] = 6 + Math.random() * 60;
      starPos[i * 3 + 2] = -20 - Math.random() * 90;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
      color: 0xffffff, size: 0.5, map: haloTex, transparent: true, depthWrite: false,
    }));
    stars.frustumCulled = false;
    levelGroup.add(stars);
  }

  // platforms
  for (const p of L.plats) {
    const color = p.t === 'light' ? 0xffd76a : p.t === 'dark' ? 0xb78cff
      : p.t === 'move' ? 0x6fd8c9 : worldDef.island;
    const mesh = new THREE.Mesh(boxGeo(p.w, 1, p.d), mat(color));
    mesh.position.set(p.x, p.y - 0.5, p.z);
    mesh.castShadow = true; mesh.receiveShadow = true;
    // grassy top cap
    const cap = new THREE.Mesh(boxGeo(p.w + 0.06, 0.18, p.d + 0.06),
      mat(p.t === 'light' ? 0xffe9a3 : p.t === 'dark' ? 0xd9c2ff : p.t === 'move' ? 0x9ff0e2 : 0xa8c686));
    cap.position.set(p.x, p.y + 0.02, p.z);
    cap.receiveShadow = true;
    levelGroup.add(mesh); levelGroup.add(cap);
    const col = {
      minX: p.x - p.w / 2, maxX: p.x + p.w / 2,
      minZ: p.z - p.d / 2, maxZ: p.z + p.d / 2,
      top: p.y, mesh, cap, plat: p, baseX: p.x, baseZ: p.z,
      dx: 0, dz: 0, // per-frame delta (moving platforms)
    };
    colliders.push(col);
  }

  // shards
  const shardGeo = new THREE.OctahedronGeometry(0.42);
  for (const s of L.shards) {
    const color = s.phase === 'dark' ? 0xb78cff : 0xffd76a;
    const mesh = new THREE.Mesh(shardGeo, new THREE.MeshStandardMaterial({
      color, emissive: color, emissiveIntensity: 1.6, roughness: 0.2, metalness: 0.1,
    }));
    mesh.position.set(s.x, s.y, s.z);
    levelGroup.add(mesh);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: haloTex, color, transparent: true, opacity: 0.55, depthWrite: false,
    }));
    halo.scale.set(2.2, 2.2, 1);
    halo.position.copy(mesh.position);
    levelGroup.add(halo);
    shards.push({ ...s, mesh, halo, taken: false, spin: Math.random() * Math.PI * 2 });
  }

  // spikes: red cone row on a dark strip
  for (const sp of L.spikes) {
    const strip = new THREE.Mesh(boxGeo(sp.w, 0.3, sp.d), mat(0x3a2a2a));
    strip.position.set(sp.x, sp.y + 0.15, sp.z);
    levelGroup.add(strip);
    const coneGeo = new THREE.ConeGeometry(0.32, 0.75, 4);
    const coneMat = mat(0xe5484d, { flatShading: true });
    const n = Math.max(2, Math.floor(sp.w / 0.9));
    for (let i = 0; i < n; i++) {
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(sp.x - sp.w / 2 + 0.45 + i * ((sp.w - 0.9) / Math.max(1, n - 1)), sp.y + 0.65, sp.z);
      cone.rotation.y = Math.PI / 4;
      cone.castShadow = true;
      levelGroup.add(cone);
    }
    spikes.push({ ...sp, top: sp.y + 0.75 });
  }

  // springs
  for (const sp of L.springs) {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.0, 0.3, 20), mat(0x3fae6a));
    base.position.set(sp.x, sp.y + 0.15, sp.z);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.22, 20),
      mat(0x7dffb0, { emissive: 0x2f9e57, emissiveIntensity: 0.7 }));
    pad.position.set(sp.x, sp.y + 0.38, sp.z);
    levelGroup.add(base); levelGroup.add(pad);
    springs.push({ ...sp, mesh: pad, baseY: sp.y + 0.38 });
  }

  // checkpoints
  for (const cp of L.checkpoints) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.09, 10, 28),
      new THREE.MeshStandardMaterial({ color: 0x6fd8c9, emissive: 0x2fae9e, emissiveIntensity: 0.9 }));
    ring.position.set(cp.x, cp.y + 1.1, cp.z);
    ring.rotation.y = Math.PI / 2;
    levelGroup.add(ring);
    checkpoints.push({ ...cp, mesh: ring, hit: false });
  }

  // goal portal
  const ringGeo = new THREE.TorusGeometry(1.5, 0.16, 12, 40);
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshStandardMaterial({
    color: 0xffd76a, emissive: 0xffb800, emissiveIntensity: 1.4, roughness: 0.3,
  }));
  ring.position.set(L.goal[0], L.goal[1] + 1.6, L.goal[2]);
  levelGroup.add(ring);
  const goalHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: haloTex, color: 0xffd76a, transparent: true, opacity: 0.5, depthWrite: false,
  }));
  goalHalo.scale.set(6, 6, 1);
  goalHalo.position.copy(ring.position);
  levelGroup.add(goalHalo);
  goal = { x: L.goal[0], y: L.goal[1], z: L.goal[2], mesh: ring, halo: goalHalo };
}

// ---------- player ----------
const playerGroup = new THREE.Group();
const playerCore = new THREE.Mesh(
  new THREE.IcosahedronGeometry(0.55, 1),
  new THREE.MeshStandardMaterial({ color: 0xffd76a, emissive: 0xffb800, emissiveIntensity: 1.8, roughness: 0.25 })
);
playerCore.castShadow = true;
const playerHalo = new THREE.Sprite(new THREE.SpriteMaterial({
  map: haloTex, color: 0xffd76a, transparent: true, opacity: 0.6, depthWrite: false,
}));
playerHalo.scale.set(3.4, 3.4, 1);
const playerLight = new THREE.PointLight(0xffd76a, 12, 16);
playerLight.position.set(0, 1, 0);
playerGroup.add(playerCore); playerGroup.add(playerHalo); playerGroup.add(playerLight);
scene.add(playerGroup);

const player = {
  pos: new THREE.Vector3(0, 1, 2),
  vel: new THREE.Vector3(),
  grounded: false,
  groundCol: null,
  coyote: 0, buffer: 0,
  face: 1, // squash/stretch factor target
  squash: 1,
  dead: false,
};

// ---------- game state ----------
let state = 'menu'; // menu | playing | paused | complete | gamecomplete
let levelIdx = 0;
let phase = 'light'; // 'light' | 'dark'
let phaseBlend = 0; // 0 = light, 1 = dark (animated)
let levelTime = 0;
let deaths = 0; // deaths this level
let totalDeaths = 0;
let shardsGot = 0;
let respawn = new THREE.Vector3(0, 1, 2);
let elapsed = 0; // global clock for animations
let goalReached = false;

const keys = Object.create(null);
const LIGHT_COLOR = new THREE.Color(0xffd76a);
const DARK_COLOR = new THREE.Color(0xb78cff);

function setPhase(p, silent = false) {
  if (phase === p) return;
  phase = p;
  const dark = p === 'dark';
  playerCore.material.emissive.setHex(dark ? 0x8a5cff : 0xffb800);
  playerCore.material.color.setHex(dark ? 0xb78cff : 0xffd76a);
  playerHalo.material.color.setHex(dark ? 0xb78cff : 0xffd76a);
  playerLight.color.setHex(dark ? 0xb78cff : 0xffd76a);
  phaseLight.color.setHex(dark ? 0x8a5cff : 0xffd76a);
  $('phase-chip').classList.toggle('dark', dark);
  $('phase-label').textContent = dark ? 'DARK' : 'LIGHT';
  if (!silent) {
    audio.phase();
    const col = dark ? 0xb78cff : 0xffd76a;
    spawnParticles(player.pos.x, player.pos.y + 0.9, player.pos.z, 18, col, 5, 2, 0.6);
    spawnRing(player.pos.x, player.pos.y + 0.9, player.pos.z, col, 5);
    trailTimer = 0.6; // colored motes stream off Lumen briefly after the shift
  }
}

// ---------- input ----------
window.addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys[e.code] = true;
  audio.ensure();
  if (e.code === 'Space') player.buffer = JUMP_BUFFER;
  if (e.code === 'KeyE' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
    if (state === 'playing') setPhase(phase === 'light' ? 'dark' : 'light');
  }
  if (e.code === 'KeyR' && state === 'playing') restartLevel();
  if (e.code === 'KeyM') toggleMute();
  if ((e.code === 'KeyP' || e.code === 'Escape')) {
    if (state === 'playing') pauseGame();
    else if (state === 'paused') resumeGame();
  }
  if (e.code === 'Enter' && state === 'menu') startLevel(save.unlocked);
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (e.code === 'Space' && player.vel.y > 4) player.vel.y *= 0.45; // variable jump height
});
window.addEventListener('resize', onResize);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state === 'playing') pauseGame();
});
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
onResize();

// ---------- physics ----------
function platformActive(col) {
  if (col.plat.t === 'light') return phase === 'light';
  if (col.plat.t === 'dark') return phase === 'dark';
  return true;
}

function stepPhysics(dt) {
  // move input (camera is fixed: W = -Z, S = +Z, A = -X, D = +X)
  let ix = 0, iz = 0;
  if (keys.KeyA || keys.ArrowLeft) ix -= 1;
  if (keys.KeyD || keys.ArrowRight) ix += 1;
  if (keys.KeyW || keys.ArrowUp) iz -= 1;
  if (keys.KeyS || keys.ArrowDown) iz += 1;
  const len = Math.hypot(ix, iz) || 1;
  ix /= len; iz /= len;
  const accel = player.grounded ? RUN_ACCEL : AIR_ACCEL;
  player.vel.x += ix * accel * dt;
  player.vel.z += iz * accel * dt;
  // friction / clamp — per axis, so releasing forward while strafing
  // actually stops you (otherwise landing momentum slides you off
  // small platforms while you turn).
  const hSpeed = Math.hypot(player.vel.x, player.vel.z);
  const max = RUN_SPEED;
  if (hSpeed > max) {
    player.vel.x *= max / hSpeed;
    player.vel.z *= max / hSpeed;
  }
  if (player.grounded) {
    const f = Math.max(0, 1 - 12 * dt);
    if (ix === 0) player.vel.x *= f;
    if (iz === 0) player.vel.z *= f;
  }

  // jump
  player.coyote = player.grounded ? COYOTE : Math.max(0, player.coyote - dt);
  player.buffer = Math.max(0, player.buffer - dt);
  if (player.buffer > 0 && player.coyote > 0) {
    player.vel.y = JUMP_VEL;
    player.grounded = false;
    player.groundCol = null;
    player.coyote = 0; player.buffer = 0;
    player.squash = 1.35;
    audio.jump();
    spawnParticles(player.pos.x, player.pos.y + 0.1, player.pos.z, 8, 0xffffff, 2, 1, 0.4);
  }

  player.vel.y -= GRAVITY * dt;
  if (player.vel.y < -32) player.vel.y = -32;

  // moving platforms: advance + carry standing player
  for (const col of colliders) {
    if (col.plat.t !== 'move') continue;
    const s = Math.sin((elapsed * Math.PI * 2) / col.plat.period);
    const nx = col.baseX + (col.plat.mx || 0) * (0.5 + 0.5 * s);
    const nz = col.baseZ + (col.plat.mz || 0) * (0.5 + 0.5 * s);
    col.dx = nx - col.mesh.position.x;
    col.dz = nz - col.mesh.position.z;
    col.mesh.position.x = nx; col.mesh.position.z = nz;
    col.cap.position.x = nx; col.cap.position.z = nz;
    col.minX = nx - col.plat.w / 2; col.maxX = nx + col.plat.w / 2;
    col.minZ = nz - col.plat.d / 2; col.maxZ = nz + col.plat.d / 2;
    if (player.groundCol === col) {
      player.pos.x += col.dx;
      player.pos.z += col.dz;
    }
  }

  // integrate
  const prevY = player.pos.y;
  player.pos.x += player.vel.x * dt;
  player.pos.y += player.vel.y * dt;
  player.pos.z += player.vel.z * dt;

  // ground collision (only when falling, feet crossing a top)
  player.grounded = false;
  const wasGround = player.groundCol;
  player.groundCol = null;
  if (player.vel.y <= 0.01) {
    for (const col of colliders) {
      if (!platformActive(col)) continue;
      if (player.pos.x < col.minX - PLAYER_HALF + 0.12 || player.pos.x > col.maxX + PLAYER_HALF - 0.12) continue;
      if (player.pos.z < col.minZ - PLAYER_HALF + 0.12 || player.pos.z > col.maxZ + PLAYER_HALF - 0.12) continue;
      if (prevY >= col.top - 0.05 && player.pos.y <= col.top + 0.05) {
        player.pos.y = col.top;
        if (player.vel.y < -14) {
          player.squash = 0.65;
          audio.land();
          spawnParticles(player.pos.x, player.pos.y + 0.1, player.pos.z, 12, 0xdfe8ff, 2.5, 1.2, 0.5);
        }
        player.vel.y = 0;
        player.grounded = true;
        player.groundCol = col;
        break;
      }
    }
  }
  if (wasGround && !player.groundCol && player.grounded === false && player.vel.y <= 0.01) {
    // walked off an edge: keep coyote (handled by coyote timer)
  }

  // step-up assist: walking into a low rise (<=0.95) snaps the feet up,
  // so small height differences never feel like walls.
  if (player.grounded) {
    for (const col of colliders) {
      if (!platformActive(col)) continue;
      if (player.pos.x < col.minX - PLAYER_HALF + 0.12 || player.pos.x > col.maxX + PLAYER_HALF - 0.12) continue;
      if (player.pos.z < col.minZ - PLAYER_HALF + 0.12 || player.pos.z > col.maxZ + PLAYER_HALF - 0.12) continue;
      const rise = col.top - player.pos.y;
      if (rise > 0.01 && rise <= 0.95) {
        player.pos.y = col.top;
        player.groundCol = col;
        break;
      }
    }
  }

  // springs
  for (const sp of springs) {
    if (player.grounded && Math.abs(player.pos.x - sp.x) < 1.0 && Math.abs(player.pos.z - sp.z) < 1.0
      && Math.abs(player.pos.y - sp.y) < 0.4) {
      player.vel.y = 18;
      player.grounded = false; player.groundCol = null;
      player.squash = 1.4;
      audio.spring();
      spawnParticles(sp.x, sp.y + 0.5, sp.z, 20, 0x7dffb0, 3, 4, 0.6);
      spawnRing(sp.x, sp.y + 0.5, sp.z, 0x7dffb0, 3);
      addShake(0.12);
    }
  }

  // shards
  for (const s of shards) {
    if (s.taken) continue;
    if (s.phase !== 'any' && s.phase !== phase) continue;
    const dx = player.pos.x - s.x, dy = (player.pos.y + 0.9) - s.y, dz = player.pos.z - s.z;
    if (dx * dx + dy * dy + dz * dz < 1.9) {
      s.taken = true;
      s.mesh.visible = false; s.halo.visible = false;
      shardsGot++;
      audio.shard(shardsGot);
      const col = s.phase === 'dark' ? 0xb78cff : 0xffd76a;
      spawnParticles(s.x, s.y, s.z, 26, col, 4, 3, 0.8);
      spawnRing(s.x, s.y, s.z, col, 3.5);
      // combo: chain shards collected within a short window
      combo = comboTimer > 0 ? combo + 1 : 1;
      comboTimer = COMBO_WINDOW;
      updateComboHud(true);
      updateShardHud();
      if (shardsGot === 3) toast('✦ All shards found! Now reach the golden ring!');
    }
  }

  // checkpoints
  for (const cp of checkpoints) {
    if (cp.hit) continue;
    const dx = player.pos.x - cp.x, dz = player.pos.z - cp.z;
    if (dx * dx + dz * dz < 2.6 && Math.abs(player.pos.y - cp.y) < 2.5) {
      cp.hit = true;
      respawn.set(cp.x, cp.y + 0.1, cp.z);
      cp.mesh.material.color.setHex(0xffd76a);
      cp.mesh.material.emissive.setHex(0xffb800);
      audio.checkpoint();
      toast('✓ Checkpoint!');
      spawnParticles(cp.x, cp.y + 1.1, cp.z, 16, 0x6fd8c9, 3, 3, 0.7);
    }
  }

  // spikes
  for (const sp of spikes) {
    if (Math.abs(player.pos.x - sp.x) < sp.w / 2 + PLAYER_HALF * 0.5
      && Math.abs(player.pos.z - sp.z) < sp.d / 2 + PLAYER_HALF * 0.5
      && player.pos.y < sp.top && player.pos.y + PLAYER_HEIGHT > sp.y) {
      die('The thorns got you!');
      return;
    }
  }

  // goal
  if (goal && !goalReached) {
    const dx = player.pos.x - goal.x, dz = player.pos.z - goal.z;
    if (dx * dx + dz * dz < 3.2 && Math.abs(player.pos.y + 0.9 - (goal.y + 1.6)) < 2.4) {
      levelComplete();
      return;
    }
  }

  // fell off
  if (player.pos.y < lowestY - KILL_BELOW) {
    die('You drifted into the void…');
  }
}

function die(msg) {
  if (state !== 'playing') return;
  deaths++;
  totalDeaths++;
  audio.death();
  spawnParticles(player.pos.x, player.pos.y + 0.9, player.pos.z, 34, 0xff6b6b, 5, 4, 0.9);
  addShake(0.35);
  flash('#ff3b30', 0.4);
  resetCombo();
  player.pos.copy(respawn);
  player.vel.set(0, 0, 0);
  player.grounded = false; player.groundCol = null;
  toast(msg);
}

// ---------- level flow ----------
function startLevel(idx) {
  levelIdx = idx;
  const L = LEVELS[idx];
  buildLevel(idx);
  // Force a full phase reset: setPhase() early-returns when the phase is
  // unchanged, so assigning 'light' directly would leave the player's
  // colors from the previous level (violet player in a LIGHT level).
  phase = 'dark';
  setPhase('light', true);
  $('phase-chip').classList.remove('dark');
  $('phase-label').textContent = 'LIGHT';
  player.pos.set(L.spawn[0], L.spawn[1], L.spawn[2]);
  player.vel.set(0, 0, 0);
  respawn.set(L.spawn[0], L.spawn[1], L.spawn[2]);
  levelTime = 0; deaths = 0; shardsGot = 0; goalReached = false;
  resetCombo();
  trailTimer = 0; trailAcc = 0;
  $('level-chip').textContent = `Level ${idx + 1} · ${WORLDS[L.world].name}`;
  updateShardHud();
  $('timer').textContent = '0:00.0';
  menuEl.classList.add('hidden');
  completeEl.classList.add('hidden');
  gameCompleteEl.classList.add('hidden');
  pauseEl.classList.add('hidden');
  hud.classList.remove('hidden');
  state = 'playing';
  audio.ensure();
  audio.setWorld(L.world);
  // snap camera behind the player
  camera.position.copy(player.pos).add(CAM_OFFSET);
  camera.lookAt(player.pos.x + CAM_LOOK.x, player.pos.y + CAM_LOOK.y, player.pos.z + CAM_LOOK.z);
  toast(`Level ${idx + 1}: ${L.name} — ${L.hint}`, 4200);
}

function restartLevel() {
  startLevel(levelIdx);
}

function pauseGame() {
  if (state !== 'playing') return;
  state = 'paused';
  pauseEl.classList.remove('hidden');
}
function resumeGame() {
  if (state !== 'paused') return;
  state = 'playing';
  pauseEl.classList.add('hidden');
}

function medalFor(time, par) {
  if (time <= par) return 'gold';
  if (time <= par * 1.4) return 'silver';
  return 'bronze';
}
function levelComplete() {
  goalReached = true;
  state = 'complete';
  audio.goal();
  spawnParticles(goal.x, goal.y + 1.6, goal.z, 60, 0xffd76a, 6, 5, 1.1);
  spawnParticles(goal.x, goal.y + 1.6, goal.z, 24, 0xb78cff, 5, 4, 1.0);
  spawnRing(goal.x, goal.y + 1.6, goal.z, 0xffd76a, 10);
  flash('#ffd76a', 0.22);
  addShake(0.15);
  const L = LEVELS[levelIdx];
  const medal = medalFor(levelTime, L.par);
  const prev = save.best[levelIdx];
  const best = !prev || levelTime < prev.time
    ? { time: levelTime, shards: shardsGot, medal }
    : { time: prev.time, shards: Math.max(prev.shards, shardsGot), medal: prev.medal === 'gold' || medal === 'gold' ? 'gold' : prev.medal === 'silver' || medal === 'silver' ? 'silver' : 'bronze' };
  save.best[levelIdx] = best;
  save.unlocked = Math.max(save.unlocked, Math.min(levelIdx + 1, LEVELS.length - 1));
  storeSave();
  $('lc-medal').textContent = medal === 'gold' ? '🥇' : medal === 'silver' ? '🥈' : '🥉';
  $('lc-title').textContent = `${L.name} — Complete!`;
  $('lc-sub').textContent = medal === 'gold'
    ? 'Golden run! Under par time — the sky is proud of you.'
    : medal === 'silver' ? 'Silver! A little faster and it would be gold.'
    : 'Finished! Beat the par time for gold.';
  $('lc-time').textContent = fmtTime(levelTime);
  $('lc-shards').textContent = `${shardsGot} / 3`;
  $('lc-deaths').textContent = String(deaths);
  $('btn-next').style.display = levelIdx + 1 < LEVELS.length ? '' : 'none';
  completeEl.classList.remove('hidden');
  if (levelIdx + 1 >= LEVELS.length) {
    setTimeout(showGameComplete, 400);
  }
  buildLevelGrid();
}

function showGameComplete() {
  state = 'gamecomplete';
  completeEl.classList.add('hidden');
  const totalShards = Object.values(save.best).reduce((a, b) => a + (b.shards || 0), 0);
  const golds = Object.values(save.best).filter((b) => b.medal === 'gold').length;
  $('gc-shards').textContent = `${totalShards} / 36`;
  $('gc-golds').textContent = `${golds} / 12`;
  $('gc-deaths').textContent = String(save.deaths + totalDeaths);
  gameCompleteEl.classList.remove('hidden');
}

function updateShardHud() {
  $('shard-count').textContent = `${shardsGot} / 3`;
  const chip = $('shard-count').parentElement;
  chip.classList.remove('pop');
  void chip.offsetWidth;
  chip.classList.add('pop');
}

// ---------- UI wiring ----------
function buildLevelGrid() {
  const grid = $('level-grid');
  grid.innerHTML = '';
  LEVELS.forEach((L, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `lvl world${L.world + 1}`;
    b.disabled = i > save.unlocked;
    b.textContent = String(i + 1);
    const best = save.best[i];
    if (best) {
      const m = document.createElement('span');
      m.className = 'medal';
      m.textContent = best.medal === 'gold' ? '🥇' : best.medal === 'silver' ? '🥈' : '🥉';
      b.appendChild(m);
    }
    b.addEventListener('click', () => {
      audio.ensure(); audio.click();
      startLevel(i);
    });
    grid.appendChild(b);
  });
}
buildLevelGrid();

$('btn-play').addEventListener('click', () => {
  audio.ensure(); audio.click();
  startLevel(save.unlocked);
});
$('btn-how').addEventListener('click', () => {
  $('how-box').classList.toggle('hidden');
});
$('btn-pause').addEventListener('click', () => pauseGame());
$('btn-resume').addEventListener('click', () => { audio.click(); resumeGame(); });
$('btn-restart').addEventListener('click', () => { audio.click(); restartLevel(); });
$('btn-quit').addEventListener('click', () => {
  audio.click();
  state = 'menu';
  pauseEl.classList.add('hidden');
  hud.classList.add('hidden');
  menuEl.classList.remove('hidden');
  buildLevelGrid();
});
$('btn-next').addEventListener('click', () => {
  audio.click();
  if (levelIdx + 1 < LEVELS.length) startLevel(levelIdx + 1);
});
$('btn-replay').addEventListener('click', () => { audio.click(); restartLevel(); });
$('btn-lc-menu').addEventListener('click', () => {
  audio.click();
  state = 'menu';
  completeEl.classList.add('hidden');
  hud.classList.add('hidden');
  menuEl.classList.remove('hidden');
  buildLevelGrid();
});
$('btn-again').addEventListener('click', () => { audio.click(); startLevel(0); });
$('btn-gc-menu').addEventListener('click', () => {
  audio.click();
  state = 'menu';
  gameCompleteEl.classList.add('hidden');
  hud.classList.add('hidden');
  menuEl.classList.remove('hidden');
  buildLevelGrid();
});

// ---------- visuals per frame ----------
const skyLight = new THREE.Color();
const skyDark = new THREE.Color();
const fogLight = new THREE.Color();
const fogDark = new THREE.Color();
const camTarget = new THREE.Vector3();
const camPos = new THREE.Vector3();

function updateVisuals(dt) {
  // phase blend (animated)
  const target = phase === 'dark' ? 1 : 0;
  phaseBlend += (target - phaseBlend) * Math.min(1, dt * 5);
  skyLight.setHex(worldDef.light.sky);
  skyDark.setHex(worldDef.dark.sky);
  fogLight.setHex(worldDef.light.fog);
  fogDark.setHex(worldDef.dark.fog);
  scene.background.copy(skyLight).lerp(skyDark, phaseBlend);
  scene.fog.color.copy(fogLight).lerp(fogDark, phaseBlend);
  phaseLight.position.set(player.pos.x, player.pos.y + 3, player.pos.z);
  phaseLight.intensity = 6 + Math.sin(elapsed * 2.2) * 1.5;

  // shockwave rings + phase-shift trail
  updateRings(dt);
  if (trailTimer > 0) {
    trailTimer -= dt;
    trailAcc += dt;
    while (trailAcc > 0.05) {
      trailAcc -= 0.05;
      spawnParticles(player.pos.x, player.pos.y + 0.9, player.pos.z, 2,
        TRAIL_COLOR[phase], 1.2, 0.6, 0.45);
    }
  }

  // platform phase opacity
  for (const col of colliders) {
    if (col.plat.t === 'light' || col.plat.t === 'dark') {
      const active = platformActive(col);
      const want = active ? 1 : 0.1;
      col.mesh.material.transparent = true;
      col.cap.material.transparent = true;
      col.mesh.material.opacity += (want - col.mesh.material.opacity) * Math.min(1, dt * 8);
      col.cap.material.opacity = col.mesh.material.opacity;
    }
  }

  // shards spin + bob
  for (const s of shards) {
    if (s.taken) continue;
    s.spin += dt * 2.2;
    s.mesh.rotation.y = s.spin;
    s.mesh.position.y = s.y + Math.sin(elapsed * 2 + s.spin) * 0.18;
    s.halo.position.y = s.mesh.position.y;
    s.halo.material.opacity = 0.4 + Math.sin(elapsed * 3 + s.spin) * 0.15;
  }

  // goal ring spin
  if (goal) {
    goal.mesh.rotation.z += dt * 0.8;
    goal.mesh.rotation.y = Math.sin(elapsed * 0.7) * 0.25;
    goal.halo.material.opacity = 0.4 + Math.sin(elapsed * 2.4) * 0.12;
  }

  // checkpoints pulse
  for (const cp of checkpoints) {
    cp.mesh.rotation.y += dt * 0.6;
    const s = 1 + Math.sin(elapsed * 3) * 0.05;
    cp.mesh.scale.set(s, s, s);
  }

  // springs bounce
  for (const sp of springs) {
    sp.mesh.position.y = sp.baseY + Math.sin(elapsed * 4) * 0.06;
  }

  // decorative islands bob
  for (const d of decor) {
    d.mesh.position.y = d.baseY + Math.sin(elapsed * 0.5 + d.phase) * 0.7;
    d.mesh.rotation.y += dt * 0.03;
  }

  // player squash & stretch + spin
  player.squash += (1 - player.squash) * Math.min(1, dt * 10);
  const stretchY = player.squash;
  const stretchXZ = 1 + (1 - player.squash) * 0.6;
  playerCore.scale.set(stretchXZ, stretchY, stretchXZ);
  playerCore.rotation.y += dt * (player.grounded ? 1.2 : 3.2);
  playerGroup.position.copy(player.pos);
  playerGroup.position.y = player.pos.y + 0.95;
  playerHalo.material.opacity = 0.5 + Math.sin(elapsed * 3.1) * 0.12;
  playerLight.intensity = 11 + Math.sin(elapsed * 3.1) * 1.5;

  // camera follow (smooth)
  camTarget.set(
    player.pos.x + CAM_LOOK.x,
    player.pos.y + CAM_LOOK.y,
    player.pos.z + CAM_LOOK.z,
  );
  camPos.copy(player.pos).add(CAM_OFFSET);
  camera.position.lerp(camPos, Math.min(1, dt * 4.5));
  camera.lookAt(camTarget);
  // screen shake (decays fast; small so it never hides the player)
  if (shakeAmp > 0.001) {
    camera.position.x += (Math.random() - 0.5) * shakeAmp;
    camera.position.y += (Math.random() - 0.5) * shakeAmp;
    camera.position.z += (Math.random() - 0.5) * shakeAmp * 0.5;
    shakeAmp = Math.max(0, shakeAmp - dt * 1.6);
  }
  // sun shadow follows the player
  sun.position.set(player.pos.x + 12, player.pos.y + 24, player.pos.z + 8);
  sun.target.position.set(player.pos.x, player.pos.y, player.pos.z - 6);
  sun.target.updateMatrixWorld();
}

// ---------- main loop (fixed timestep physics) ----------
let last = performance.now();
let acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  elapsed += dt;

  if (state === 'playing') {
    levelTime += dt;
    $('timer').textContent = fmtTime(levelTime);
    // combo window decays in game time; lapsing clears the chain
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) { combo = 0; updateComboHud(); }
    }
    acc += dt;
    let steps = 0;
    while (acc >= FIXED_DT && steps < 5) {
      stepPhysics(FIXED_DT);
      acc -= FIXED_DT;
      steps++;
      if (state !== 'playing') { acc = 0; break; }
    }
    if (steps >= 5) acc = 0;
  }

  updateParticles(dt);
  updateVisuals(dt);
  renderer.render(scene, camera);
}

// menu backdrop: build level 1 behind the menu so the title isn't on black
buildLevel(0);
player.pos.set(0, 1, 2);
camera.position.copy(player.pos).add(CAM_OFFSET);
camera.lookAt(player.pos.x + CAM_LOOK.x, player.pos.y + CAM_LOOK.y, player.pos.z + CAM_LOOK.z);
requestAnimationFrame(frame);

// debug / e2e hook (read-only introspection for tests)
window.__lumina = {
  get state() { return state; },
  get level() { return levelIdx; },
  get phase() { return phase; },
  get shards() { return shardsGot; },
  get combo() { return combo; },
  get deaths() { return deaths; },
  get time() { return levelTime; },
  shardsLeft: () => shards.filter((s) => !s.taken).map((s) => ({ x: s.x, y: s.y, z: s.z, phase: s.phase })),
  get grounded() { return player.grounded; },
  get vy() { return player.vel.y; },
  get vz() { return player.vel.z; },
  groundPlat: () => {
    const c = player.groundCol;
    if (!c) return null;
    return {
      x: (c.minX + c.maxX) / 2, z: (c.minZ + c.maxZ) / 2,
      w: c.maxX - c.minX, d: c.maxZ - c.minZ, top: c.top, t: c.plat.t,
    };
  },
  levelData: () => LEVELS[levelIdx],
  // live platform positions (movers included, current centers)
  platforms: () => colliders.map((c) => ({
    x: (c.minX + c.maxX) / 2, z: (c.minZ + c.maxZ) / 2,
    w: c.maxX - c.minX, d: c.maxZ - c.minZ, top: c.top, t: c.plat.t,
    baseX: c.baseX, baseZ: c.baseZ,
  })),
  playerPos: () => ({ x: player.pos.x, y: player.pos.y, z: player.pos.z }),
  startLevel,
};
