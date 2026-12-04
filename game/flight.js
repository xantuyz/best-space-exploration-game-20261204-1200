// DAWN TENDER — flight: thrust, drift, braking, fuel, debris hits and storm
// exposure. Pure sim: it reads an input object and a world state, and moves
// the ship one fixed step. No drawing, no browser, no clock.
//
// Input shape (all booleans unless noted):
//   { up, down, left, right, brake, burst, burstPressed }

import {
  DEBRIS_DAMAGE,
  FUEL_THRUST_PER_SECOND,
  GATE,
  INVULNERABLE_SECONDS,
  SHIP,
  BURST_COOLDOWN_SECONDS,
  BURST_SPEED,
  STEP,
  distance,
  inSafeLane,
  stormDamagePerSecond,
} from './world.js';

/** Events flight can report, as bit flags. */
export const FLIGHT_HIT = 1;
export const FLIGHT_STORM = 2;
export const FLIGHT_BURST = 4;
export const FLIGHT_OUT_OF_FUEL = 8;

const MAP_TOP = 84;
const MAP_BOTTOM = 424;
const MAP_LEFT = 8;
const MAP_RIGHT = 1272;

/** True while the ship is inside any active storm band. */
export function inStorm(state) {
  const ship = state.ship;
  // The Cradle Gate shelters the ship: the start and the finish are safe.
  if (distance(ship.x, ship.y, GATE.x, GATE.y) < 90) return false;
  for (const band of state.bands) {
    if (!band.active) continue;
    if (ship.x >= band.x0 && ship.x <= band.x1 && ship.y > MAP_TOP && ship.y < MAP_BOTTOM) return true;
  }
  return false;
}

/**
 * One fixed step of flight. Thrust costs fuel; coasting and braking are
 * free, so an empty tank can still drift home. Debris hits cost hull and
 * grant a second of grace; storm bands drain hull unless the ship is in
 * the Glassroot safe lane. Bands drift slowly and new ones switch on at
 * their forecast times.
 */
export function stepFlight(state, input, dt) {
  let events = 0;
  const ship = state.ship;

  // Storm forecast: a band announces itself 5 s before it switches on.
  for (let i = 0; i < state.bands.length; i += 1) {
    const band = state.bands[i];
    if (band.active || band.announced) continue;
    const forecastAt = i === 1 ? 120 : 240;
    if (state.elapsed >= forecastAt - 5 && state.forecastBand === -1) {
      state.forecastBand = i;
      state.forecastTimer = 5;
    }
  }
  if (state.forecastTimer > 0) {
    state.forecastTimer -= dt;
    if (state.forecastTimer <= 0) {
      const band = state.bands[state.forecastBand];
      band.active = true;
      band.announced = true;
      state.forecastBand = -1;
      state.log.push('WARNING: STORM BAND MOVING IN');
    }
  }
  for (const band of state.bands) {
    if (!band.active) continue;
    band.x0 += band.drift * dt;
    band.x1 += band.drift * dt;
    if (band.x0 < 40 || band.x1 > 1240) band.drift = -band.drift;
  }

  const thrusting =
    (input.up || input.down || input.left || input.right) && state.fuel > 0;
  if (!thrusting && state.fuel < 20) {
    // Solar trickle: an empty-ish tank slowly recovers to 20, so a pilot
    // who burns the tank dry can always fly again — never a softlock.
    state.fuel = Math.min(20, state.fuel + 0.4 * dt);
  }
  if (thrusting) {
    const ax = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const ay = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    const len = Math.hypot(ax, ay) || 1;
    ship.vx += (ax / len) * SHIP.thrust * dt;
    ship.vy += (ay / len) * SHIP.thrust * dt;
    state.fuel = Math.max(0, state.fuel - FUEL_THRUST_PER_SECOND * dt);
    if (state.fuel === 0) events |= FLIGHT_OUT_OF_FUEL;
    if (Math.hypot(ship.vx, ship.vy) > 0.5) {
      ship.angle = Math.atan2(ship.vy, ship.vx);
    }
  }

  if (input.brake) {
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > 0) {
      const drop = Math.min(speed, SHIP.brake * dt);
      ship.vx -= (ship.vx / speed) * drop;
      ship.vy -= (ship.vy / speed) * drop;
    }
  }

  // Sailmoss burst: a fuel-free push, on cooldown.
  if (input.burstPressed && state.upgrades.sailmoss && ship.burstCooldown <= 0) {
    const speed = Math.hypot(ship.vx, ship.vy);
    let dx = 1;
    let dy = 0;
    if (speed > 20) {
      dx = ship.vx / speed;
      dy = ship.vy / speed;
    } else if (input.up || input.down || input.left || input.right) {
      dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;
    }
    ship.vx = dx * BURST_SPEED;
    ship.vy = dy * BURST_SPEED;
    ship.burstCooldown = BURST_COOLDOWN_SECONDS;
    ship.burstFlash = 0.6;
    events |= FLIGHT_BURST;
  }
  if (ship.burstCooldown > 0) ship.burstCooldown -= dt;
  if (ship.burstFlash > 0) ship.burstFlash -= dt;

  // Gentle drag, then clamp to top speed and the map edge.
  const drag = Math.max(0, 1 - SHIP.drag * dt);
  ship.vx *= drag;
  ship.vy *= drag;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > SHIP.maxSpeed) {
    ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
    ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
  }
  ship.x = Math.min(MAP_RIGHT, Math.max(MAP_LEFT, ship.x + ship.vx * dt));
  ship.y = Math.min(MAP_BOTTOM, Math.max(MAP_TOP, ship.y + ship.vy * dt));
  if (ship.x === MAP_LEFT || ship.x === MAP_RIGHT) ship.vx = 0;
  if (ship.y === MAP_TOP || ship.y === MAP_BOTTOM) ship.vy = 0;

  if (ship.invulnerable > 0) ship.invulnerable -= dt;

  // Debris: a hit costs hull, knocks the ship back and grants grace.
  for (const rock of state.debris) {
    if (ship.invulnerable > 0) break;
    const d = distance(ship.x, ship.y, rock.x, rock.y);
    if (d < SHIP.radius + rock.radius) {
      state.hull = Math.max(0, state.hull - DEBRIS_DAMAGE);
      ship.invulnerable = INVULNERABLE_SECONDS;
      const push = Math.max(0.001, d);
      ship.vx = ((ship.x - rock.x) / push) * 120;
      ship.vy = ((ship.y - rock.y) / push) * 120;
      events |= FLIGHT_HIT;
      break;
    }
  }

  // Storm exposure drains hull; the safe lane and the Ember upgrade soften it.
  if (inStorm(state) && !inSafeLane(state)) {
    state.hull = Math.max(0, state.hull - stormDamagePerSecond(state) * dt);
    events |= FLIGHT_STORM;
  }

  return events;
}

/** How long the ship has spent flying, in seconds. */
export function flightTime(state) {
  return state.elapsed;
}

export { STEP };
