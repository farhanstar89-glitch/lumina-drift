// Lumina Drift — level data.
// Physics reference: gravity 30, jump velocity 12 → max jump height 2.4, air time
// 0.8s, run speed 8.5 → ~6.8 horizontal per jump. Design limits used here:
// horizontal gap <= 4, vertical rise <= 1.8 per jump, platform depth >= 3.
// Coordinates: y = platform TOP surface. Player feet stand on y. Levels run -Z.
//
// Platform: { x, y, z, w, d, t }
//   t: 'solid' (always) | 'light' (Light phase only) | 'dark' (Dark phase only)
//      | 'move' (oscillates by mx/mz over period seconds, ping-pong)
// Shard: { x, y, z, phase: 'any' | 'light' | 'dark' } — floats ~1.2 above a surface.
// Spike: { x, y, z, w, d } — hazard strip sitting on a platform top (height 0.7).
// Spring: { x, y, z } — launch pad, vy = 18 (reaches +5.4).
// Checkpoint: { x, y, z } — respawn point on a platform.

export const WORLDS = [
  {
    name: 'Dawn Meadows',
    skyTop: 0x8ec9ff, skyBottom: 0xffe9b8, fog: 0xcfe4ff,
    island: 0x8fae6b, islandSide: 0x5d7a44, accent: 0xffd76a,
    light: { sky: 0xfff2c4, fog: 0xffe9b8 }, dark: { sky: 0x2a2350, fog: 0x3a2f66 },
  },
  {
    name: 'Dusk Ruins',
    skyTop: 0x5a4a8f, skyBottom: 0xff9e57, fog: 0xd8a0b0,
    island: 0xa8765a, islandSide: 0x6e4a38, accent: 0xff9e57,
    light: { sky: 0xffd9a0, fog: 0xffc890 }, dark: { sky: 0x241a3e, fog: 0x33244f },
  },
  {
    name: 'Midnight Sky',
    skyTop: 0x0b1030, skyBottom: 0x3a2a6e, fog: 0x2a2350,
    island: 0x5a5a9e, islandSide: 0x38386a, accent: 0xb78cff,
    light: { sky: 0xcfd8ff, fog: 0x9fb0e8 }, dark: { sky: 0x0a0618, fog: 0x140a2e },
  },
];

function P(x, y, z, w, d, t = 'solid', o = {}) { return { x, y, z, w, d, t, ...o }; }
function S(x, y, z, phase = 'any') { return { x, y, z, phase }; }

export const LEVELS = [
  // ---- World 0: Dawn Meadows ----
  {
    name: 'First Light', world: 0, par: 25,
    hint: 'Run, jump, grab all 3 shards, reach the golden ring!',
    spawn: [0, 1, 2], goal: [0, 4.2, -26],
    plats: [
      P(0, 0, 0, 7, 7), P(0, 0.8, -8, 5, 4), P(2, 1.6, -14, 4, 4),
      P(-1, 2.4, -20, 4, 4), P(0, 3.2, -26, 6, 5),
    ],
    shards: [S(0, 2.0, -8), S(2, 2.8, -14), S(0, 4.4, -26)],
    spikes: [], springs: [], checkpoints: [],
  },
  {
    name: 'Two Phases', world: 0, par: 30,
    hint: 'Press E to shift phase! Gold islands live in the Light, violet ones in the Dark.',
    spawn: [0, 1, 2], goal: [0, 3.4, -22],
    plats: [
      P(0, 0, 0, 7, 7), P(0, 0.8, -8, 4, 4, 'light'), P(0, 1.6, -15, 4, 4, 'dark'),
      P(0, 2.4, -22, 6, 5),
    ],
    shards: [S(0, 2.0, -8, 'light'), S(0, 2.8, -15, 'dark'), S(0, 3.6, -22)],
    spikes: [], springs: [], checkpoints: [],
  },
  {
    name: 'Drifters', world: 0, par: 35,
    hint: 'Ride the drifting islands — jump on when they swing close.',
    spawn: [0, 1, 2], goal: [0, 4.2, -32],
    plats: [
      P(0, 0, 0, 7, 7),
      P(0, 0.8, -8, 4, 4, 'move', { mx: 6, mz: 0, period: 4 }),
      P(0, 1.6, -15, 4, 4),
      P(0, 2.4, -21, 4, 4, 'move', { mx: 0, mz: -6, period: 5 }),
      P(0, 3.2, -32, 6, 5),
    ],
    shards: [S(0, 2.0, -8), S(0, 2.8, -15), S(0, 4.4, -32)],
    spikes: [], springs: [], checkpoints: [],
  },
  {
    name: 'Thorns', world: 0, par: 35,
    hint: 'Thorns hurt! Jump clean over the red strips.',
    spawn: [0, 1, 2], goal: [0, 3.4, -24],
    plats: [
      P(0, 0, 0, 7, 7), P(0, 0.8, -9, 6, 6), P(0, 1.6, -17, 4, 4),
      P(0, 2.4, -24, 6, 5),
    ],
    shards: [S(0, 2.2, -11), S(0, 2.8, -17), S(0, 3.6, -24)],
    spikes: [{ x: 0, y: 0.8, z: -11, w: 6, d: 1.2 }],
    springs: [], checkpoints: [],
  },
  // ---- World 1: Dusk Ruins ----
  {
    name: 'Crossfade', world: 1, par: 40,
    hint: 'Light, dark, light, dark… shift with every step.',
    spawn: [0, 1, 2], goal: [0, 5.0, -32],
    plats: [
      P(0, 0, 0, 7, 7), P(0, 0.8, -8, 4, 4, 'light'), P(-2, 1.6, -14, 4, 4, 'dark'),
      P(2, 2.4, -20, 4, 4, 'light'), P(0, 3.2, -26, 4, 4, 'dark'), P(0, 4.0, -32, 6, 5),
    ],
    shards: [S(0, 2.0, -8, 'light'), S(-2, 2.8, -14, 'dark'), S(0, 5.2, -32)],
    spikes: [], springs: [], checkpoints: [],
  },
  {
    name: 'Springs', world: 1, par: 40,
    hint: 'Bounce pads launch you sky-high. Aim your landing!',
    spawn: [0, 1, 2], goal: [0, 8.1, -27],
    plats: [
      P(0, 0, 0, 7, 7), P(0, 0.8, -8, 5, 5), P(0, 5.5, -13, 5, 5),
      P(0, 6.3, -20, 4, 4, 'light'), P(0, 7.1, -27, 6, 5),
    ],
    shards: [S(0, 2.0, -8), S(0, 6.7, -13), S(0, 8.3, -27)],
    spikes: [], springs: [{ x: 0, y: 0.8, z: -8 }], checkpoints: [],
  },
  {
    name: 'The Long Way', world: 1, par: 50,
    hint: 'A long road — touch the glowing checkpoint so a fall costs less.',
    spawn: [0, 1, 2], goal: [0, 5.8, -39],
    plats: [
      P(0, 0, 0, 7, 7), P(0, 0.8, -8, 4, 3),
      P(0, 1.6, -13, 3.5, 3.5, 'move', { mx: 0, mz: -5, period: 4.5 }),
      P(0, 2.4, -21, 5, 5), P(2, 3.2, -27, 4, 4, 'dark'),
      P(-2, 4.0, -33, 4, 4, 'light'), P(0, 4.8, -39, 6, 5),
    ],
    shards: [S(0, 2.0, -8), S(0, 3.6, -21), S(0, 6.0, -39)],
    spikes: [], springs: [], checkpoints: [{ x: 0, y: 2.4, z: -21 }],
  },
  {
    name: 'Ruins Maze', world: 1, par: 55,
    hint: 'Two roads, one goal. Light road or dark road — your call.',
    spawn: [0, 1, 2], goal: [0, 5.0, -36],
    plats: [
      P(0, 0, 0, 7, 7),
      P(-4, 0.8, -8, 4, 4, 'light'), P(-4, 1.6, -15, 4, 4, 'light'),
      P(4, 0.8, -8, 4, 4, 'dark'), P(4, 1.6, -15, 4, 4, 'dark'),
      P(0, 2.4, -22, 6, 5), P(0, 3.2, -29, 4, 4), P(0, 4.0, -36, 6, 5),
    ],
    shards: [S(-4, 2.0, -8, 'light'), S(4, 2.0, -8, 'dark'), S(0, 5.2, -36)],
    spikes: [{ x: 0, y: 3.2, z: -29, w: 4, d: 1.0 }],
    springs: [], checkpoints: [{ x: 0, y: 2.4, z: -22 }],
  },
  // ---- World 2: Midnight Sky ----
  {
    name: 'Starlight Steps', world: 2, par: 45,
    hint: 'Small steps, steady feet. The night rewards patience.',
    spawn: [0, 1, 2], goal: [0, 5.0, -27],
    plats: [
      P(0, 0, 0, 6, 6), P(2, 0.8, -7, 4, 4), P(-2, 1.6, -12, 4, 4, 'light'),
      P(2, 2.4, -17, 4, 4, 'dark'), P(-2, 3.2, -22, 4, 4), P(0, 4.0, -27, 5, 4),
    ],
    shards: [S(2, 2.0, -7), S(2, 3.6, -17, 'dark'), S(0, 5.2, -27)],
    spikes: [], springs: [], checkpoints: [],
  },
  {
    name: 'Pendulum', world: 2, par: 55,
    hint: 'Swing with the drifters. Timing is everything.',
    spawn: [0, 1, 2], goal: [0, 5.0, -36],
    plats: [
      P(0, 0, 0, 6, 6),
      P(0, 0.8, -8, 4, 4, 'move', { mx: 6, mz: 0, period: 4 }),
      P(0, 1.6, -15, 4, 4, 'light'),
      P(0, 2.4, -20, 3.5, 3.5, 'move', { mx: 0, mz: -6, period: 5 }),
      P(0, 3.2, -30, 4, 4, 'dark'), P(0, 4.0, -36, 6, 5),
    ],
    shards: [S(0, 2.0, -8), S(0, 4.4, -30, 'dark'), S(0, 5.2, -36)],
    spikes: [], springs: [], checkpoints: [{ x: 0, y: 1.6, z: -15 }],
  },
  {
    name: 'The Gauntlet', world: 2, par: 70,
    hint: 'Everything you have learned, all at once. Two checkpoints. No mercy.',
    spawn: [0, 1, 2], goal: [0, 10.1, -43],
    plats: [
      P(0, 0, 0, 6, 6), P(0, 0.8, -8, 5, 4), P(0, 1.6, -14, 4, 4, 'light'),
      P(0, 2.4, -19, 3.5, 3.5, 'move', { mx: 3, mz: 0, period: 4 }),
      P(0, 3.2, -26, 4, 4, 'dark'), P(0, 7.5, -31, 5, 5),
      P(3, 8.3, -37, 4, 4, 'light'), P(0, 9.1, -43, 6, 5),
    ],
    shards: [S(0, 2.0, -9.5), S(0, 4.4, -26, 'dark'), S(0, 10.3, -43)],
    spikes: [{ x: 0, y: 0.8, z: -9.5, w: 5, d: 1.0 }],
    springs: [{ x: 0, y: 3.2, z: -26 }],
    checkpoints: [{ x: 0, y: 1.6, z: -14 }, { x: 0, y: 7.5, z: -31 }],
  },
  {
    name: 'Aurora Gate', world: 2, par: 80,
    hint: 'The last gate. Light the aurora and drift home.',
    spawn: [0, 1, 2], goal: [0, 11.0, -51],
    plats: [
      P(0, 0, 0, 7, 7), P(0, 0.8, -8, 4, 4), P(-2, 1.6, -14, 4, 4, 'dark'),
      P(2, 2.4, -20, 4, 4, 'light'),
      P(0, 3.2, -25, 4, 4, 'move', { mx: 0, mz: -5, period: 4.5 }),
      P(0, 4.0, -33, 5, 5), P(0, 4.8, -39, 4, 4), P(0, 5.6, -45, 4, 4, 'dark'),
      P(0, 10.0, -51, 6, 6),
    ],
    shards: [S(-2, 2.8, -14, 'dark'), S(0, 5.2, -33), S(0, 11.2, -51)],
    spikes: [{ x: 0, y: 4.8, z: -39, w: 4, d: 1.0 }],
    springs: [{ x: 0, y: 5.6, z: -45 }],
    checkpoints: [{ x: 0, y: 4.0, z: -33 }],
  },
];
