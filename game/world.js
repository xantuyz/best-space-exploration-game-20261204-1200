// DAWN TENDER — the world: one small star system, three abandoned orbital
// gardens, a cradle gate, salvage caches and the debris between them.
// Everything here is pure data and arithmetic: no drawing, no browser, no
// clock. The same seed always builds the same system, so a screenshot scene
// and a Node autosim can replay the exact same flight.
//
// The playfield is the fixed 1280x480 canvas. The top bar (0..76) holds the
// HUD and the bottom bar (432..480) holds the discovery log; the flyable
// map is the band between them.

/** Fixed step, in seconds: the sim runs at 60 steps a second. */
export const STEP = 1 / 60;

/** Logical canvas size; screenshots and the game share it exactly. */
export const FIELD = { width: 1280, height: 480 };

/** The eclipse countdown: a full session lasts six minutes. */
export const ECLIPSE_SECONDS = 360;

/** Elapsed seconds at which a new storm band is forecast (5 s warning). */
export const STORM_FORECAST_AT = [120, 240];

export const FUEL_START = 80;
export const FUEL_MAX = 100;
export const HULL_START = 100;
export const HULL_MAX = 100;

/** Fuel burned per second of thrust; scanning and beacons cost extra. */
export const FUEL_THRUST_PER_SECOND = 1.8;
export const FUEL_SCAN = 3;
export const FUEL_BEACON = 8;

/** Hull lost on a debris hit, and the grace period after one. */
export const DEBRIS_DAMAGE = 10;
export const INVULNERABLE_SECONDS = 1;

/** Hull lost per second inside a storm band (halved by the Ember upgrade). */
export const STORM_DAMAGE_PER_SECOND = 5;

/** Salvage caches: one take each, fuel or hull, the pilot's choice. */
export const SALVAGE_FUEL = 25;
export const SALVAGE_HULL = 30;

/** Scan reveals a site; docking needs a slow approach and a held key. */
export const SCAN_RADIUS = 120;
export const DOCK_RADIUS = 72;
export const DOCK_SPEED_MAX = 60;
export const DOCK_HOLD_SECONDS = 2;

/** Sailmoss burst: a short push that burns no fuel, on an 8 s cooldown. */
export const BURST_SPEED = 420;
export const BURST_COOLDOWN_SECONDS = 8;

/** Ship handling: thrust, top speed, brake and the gentle drift drag. */
export const SHIP = {
  radius: 14,
  thrust: 220,
  maxSpeed: 175,
  brake: 520,
  drag: 0.22,
  cruise: 135,
};

/** A small seeded generator (mulberry32): same seed, same stars and rocks. */
export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GARDENS = [
  {
    id: 'glassroot',
    name: 'GLASSROOT',
    x: 1050,
    y: 100,
    accent: '#7fe7c4',
    discovery: 'SAFE LANES OPEN',
    upgrade: 'glassroot',
  },
  {
    id: 'sailmoss',
    name: 'SAILMOSS',
    x: 1090,
    y: 325,
    accent: '#b79cff',
    discovery: 'FREE BURST UNLOCKED',
    upgrade: 'sailmoss',
  },
  {
    id: 'ember',
    name: 'EMBER REEF',
    x: 700,
    y: 92,
    accent: '#ffb35c',
    discovery: 'STARSEED SHIELDED',
    upgrade: 'ember',
  },
];

const SALVAGE_SPOTS = [
  { x: 420, y: 330 },
  { x: 640, y: 352 },
  { x: 880, y: 238 },
  { x: 560, y: 132 },
];

/**
 * Debris clusters, kept clear of the pilot's lanes (start -> Glassroot ->
 * Sailmoss -> Ember Reef -> Cradle Gate) by at least 60 px, so a straight
 * autopilot run never has to dodge and a human pilot can thread between
 * them. Each cluster is a few rocks around its centre.
 */
const DEBRIS_CLUSTERS = [
  { x: 330, y: 330, count: 4, spread: 46 },
  { x: 520, y: 330, count: 3, spread: 40 },
  { x: 830, y: 300, count: 4, spread: 48 },
  { x: 960, y: 190, count: 3, spread: 38 },
  { x: 250, y: 130, count: 3, spread: 36 },
  { x: 1180, y: 230, count: 3, spread: 34 },
];

/** The safe lane Glassroot reveals: a cyan corridor across the map. */
export const SAFE_LANE = { x0: 180, x1: 1000, y: 240, half: 26 };

/** Where the ship starts, docked at the Cradle Gate. */
export const GATE = { x: 120, y: 240 };

/**
 * Build a fresh world. `sites` are the gate, the three gardens and the four
 * salvage caches; `debris` the rocks; `bands` the storm bands (the second
 * and third arrive on forecast). `log` is the discovery log, newest last.
 */
export function createWorld(seed) {
  const random = createRandom(seed);
  const state = {
    seed,
    elapsed: 0,
    timeLeft: ECLIPSE_SECONDS,
    fuel: FUEL_START,
    hull: HULL_START,
    beacons: 0,
    salvageTaken: 0,
    upgrades: { glassroot: false, sailmoss: false, ember: false },
    score: 0,
    won: false,
    lost: false,
    loseReason: '',
    ship: { x: GATE.x, y: GATE.y, vx: 0, vy: 0, angle: 0, invulnerable: 0, burstCooldown: 0, burstFlash: 0 },
    sites: [],
    debris: [],
    bands: [],
    stars: [],
    log: [],
    banner: '',
    bannerTimer: 0,
    forecastTimer: 0,
    forecastBand: -1,
    beaconRings: [],
    dockProgress: 0,
    dockTarget: null,
    scanFlash: 0,
    marked: null,
  };

  state.sites.push({
    id: 'gate', kind: 'gate', name: 'CRADLE GATE', x: GATE.x, y: GATE.y,
    accent: '#ffd27f', scanned: true, beacon: false, radius: 46,
  });
  for (const garden of GARDENS) {
    state.sites.push({
      id: garden.id, kind: 'garden', name: garden.name, x: garden.x, y: garden.y,
      accent: garden.accent, discovery: garden.discovery, upgrade: garden.upgrade,
      scanned: false, beacon: false, radius: 58,
    });
  }
  SALVAGE_SPOTS.forEach((spot, index) => {
    state.sites.push({
      id: `salvage${index + 1}`, kind: 'salvage', name: `SALVAGE ${index + 1}`,
      x: spot.x, y: spot.y, accent: '#8fd0ff', scanned: true, beacon: false,
      taken: false, radius: 26,
    });
  });

  for (const cluster of DEBRIS_CLUSTERS) {
    for (let i = 0; i < cluster.count; i += 1) {
      const angle = random() * Math.PI * 2;
      const dist = random() * cluster.spread;
      state.debris.push({
        x: cluster.x + Math.cos(angle) * dist,
        y: cluster.y + Math.sin(angle) * dist,
        radius: 9 + random() * 9,
        spin: random() * Math.PI * 2,
      });
    }
  }

  // The first storm band is there from the start, drifting slowly.
  state.bands.push({ x0: 470, x1: 545, drift: 6, active: true, announced: true });
  state.bands.push({ x0: 820, x1: 895, drift: -5, active: false, announced: false });
  state.bands.push({ x0: 180, x1: 250, drift: 4, active: false, announced: false });

  for (let i = 0; i < 110; i += 1) {
    state.stars.push({
      x: random() * FIELD.width,
      y: random() * FIELD.height,
      size: random() < 0.85 ? 1 : 2,
      twinkle: random() * Math.PI * 2,
    });
  }

  state.log.push('FOUND: CRADLE GATE');
  return state;
}

/** Distance between two points. */
export function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** The site nearest the ship, if any, within `radius` of it. */
export function siteNear(state, radius) {
  let best = null;
  let bestDist = Infinity;
  for (const site of state.sites) {
    const d = distance(state.ship.x, state.ship.y, site.x, site.y);
    if (d < radius && d < bestDist) {
      best = site;
      bestDist = d;
    }
  }
  return best;
}

/** True while the ship is inside the Glassroot safe lane. */
export function inSafeLane(state) {
  const ship = state.ship;
  return (
    state.upgrades.glassroot &&
    ship.x > SAFE_LANE.x0 &&
    ship.x < SAFE_LANE.x1 &&
    Math.abs(ship.y - SAFE_LANE.y) < SAFE_LANE.half
  );
}

/** The storm damage per second right now (0 in the safe lane, halved by Ember). */
export function stormDamagePerSecond(state) {
  if (inSafeLane(state)) return 0;
  let damage = STORM_DAMAGE_PER_SECOND;
  if (state.upgrades.ember) damage /= 2;
  return damage;
}

/** Reset a world to its opening state, keeping the same seed. */
export function resetWorld(state) {
  const fresh = createWorld(state.seed);
  for (const key of Object.keys(fresh)) state[key] = fresh[key];
}
