// DAWN TENDER — replays: the autopilot that flies the real sim, the four
// screenshot scenes staged from it, and the autosim scenarios the build
// validates with. Nothing here fakes a HUD value: every scene is the live
// simulation frozen at a chosen tick, steered by the same controller a
// player could follow.
//
// The pilot's route is fixed: Glassroot, then Sailmoss, then Ember Reef,
// then home to the Cradle Gate. It scans each garden, docks, lights the
// beacon, and moves on.

import { STEP, SHIP, SCAN_RADIUS, DOCK_RADIUS, DOCK_SPEED_MAX, createWorld, resetWorld, distance } from './world.js';
import { stepFlight } from './flight.js';
import { stepExplore, EXPLORE_BEACON, EXPLORE_WIN, EXPLORE_LOSE } from './exploration.js';

const ROUTE = ['glassroot', 'sailmoss', 'ember'];

/** The pilot's current target: the next unlit garden, else the gate. */
export function pilotTarget(state) {
  for (const id of ROUTE) {
    const site = state.sites.find((s) => s.id === id);
    if (site && !site.beacon) return site;
  }
  return state.sites.find((s) => s.id === 'gate');
}

function blankInput() {
  return {
    up: false, down: false, left: false, right: false,
    brake: false, interact: false, interactPressed: false,
    choicePressed: false, burstPressed: false,
  };
}

/**
 * One tick of autopilot input. A proportional controller: aim for a cruise
 * velocity toward the target that shrinks as the ship closes in, thrust
 * along the velocity error, brake when close and fast. Scans on arrival,
 * then holds E to dock once slow and close.
 */
export function pilotInput(state) {
  const input = blankInput();
  const ship = state.ship;
  const target = pilotTarget(state);
  if (!target || state.won || state.lost) return input;

  const dx = target.x - ship.x;
  const dy = target.y - ship.y;
  const dist = Math.hypot(dx, dy);
  const speed = Math.hypot(ship.vx, ship.vy);

  if (!target.scanned && dist < SCAN_RADIUS) input.interactPressed = true;

  const docking = target.scanned && dist < DOCK_RADIUS && speed < DOCK_SPEED_MAX;
  if (docking && (target.kind === 'garden' || state.beacons === 3)) input.interact = true;

  // Desired velocity: cruise toward the target, easing off as we arrive.
  const desiredSpeed = Math.min(SHIP.cruise, Math.max(0, dist * 1.1));
  const ux = dist > 0.01 ? dx / dist : 0;
  const uy = dist > 0.01 ? dy / dist : 0;
  const ax = ux * desiredSpeed - ship.vx;
  const ay = uy * desiredSpeed - ship.vy;
  const deadzone = 28;
  if (ax > deadzone) input.right = true;
  else if (ax < -deadzone) input.left = true;
  if (ay > deadzone) input.down = true;
  else if (ay < -deadzone) input.up = true;
  if (dist < 70 && speed > 55) input.brake = true;
  if (input.brake) {
    input.up = false;
    input.down = false;
    input.left = false;
    input.right = false;
  }
  return input;
}

/** Advance the sim one fixed step with the pilot at the helm. */
export function pilotStep(state) {
  const input = pilotInput(state);
  const events = stepFlight(state, input, STEP) | stepExplore(state, input, STEP);
  return { input, events };
}

/**
 * Fly the pilot until `stop(state, steps)` is true or `maxSteps` pass.
 * Returns the steps flown and the last event flags.
 */
export function runPilotUntil(state, stop, maxSteps) {
  let steps = 0;
  let events = 0;
  while (steps < maxSteps) {
    const result = pilotStep(state);
    events = result.events;
    steps += 1;
    if (stop(state, steps)) break;
  }
  return { steps, events };
}

/** A short summary of the state, for logs and the shot driver. */
export function stateSummary(state) {
  return {
    fuel: Math.floor(state.fuel),
    hull: Math.floor(state.hull),
    beacons: state.beacons,
    timeLeft: Math.round(state.timeLeft),
    elapsed: Math.round(state.elapsed * 10) / 10,
    won: state.won,
    lost: state.lost,
    loseReason: state.loseReason,
    score: state.score,
    log: [...state.log],
    ship: { x: Math.round(state.ship.x), y: Math.round(state.ship.y) },
    sites: state.sites.map((s) => ({
      id: s.id, kind: s.kind, x: s.x, y: s.y,
      scanned: s.scanned, beacon: s.beacon, taken: s.taken === true,
    })),
  };
}

// ---------------------------------------------------------------------------
// Screenshot scenes. Each one returns the screen to draw over the frozen
// state. ?shot=start|flight|discovery|victory (with &seed=N, default 1).
// ---------------------------------------------------------------------------

/**
 * Stage a screenshot scene on a fresh world. The flight scene freezes
 * mid-route once the first beacon is lit and the tank has burned to about
 * 54; the discovery scene freezes just after the second beacon lights, its
 * banner and ring still showing; victory freezes on the results screen.
 */
export function stageShot(name, world) {
  resetWorld(world);
  if (name === 'flight') {
    // Freeze mid-route to the second garden: one beacon lit, the ship
    // between worlds, the tank visibly spent. (A fuel threshold cannot
    // stage this: the Glassroot->Sailmoss leg is short, so the tank only
    // crosses 54 at the beacon itself.)
    const sailmoss = world.sites.find((s) => s.id === 'sailmoss');
    runPilotUntil(
      world,
      (s) => s.beacons >= 1 && distance(s.ship.x, s.ship.y, sailmoss.x, sailmoss.y) < 200,
      360 * 60,
    );
    return { screen: 'play', info: stateSummary(world) };
  }
  if (name === 'discovery') {
    runPilotUntil(world, (s) => s.beacons >= 2, 360 * 60);
    // Let the banner and the beacon ring show for half a second.
    for (let i = 0; i < 30; i += 1) pilotStep(world);
    return { screen: 'play', info: stateSummary(world) };
  }
  if (name === 'victory') {
    runPilotUntil(world, (s) => s.won, 360 * 60);
    for (let i = 0; i < 30; i += 1) {
      stepFlight(world, blankInput(), STEP);
      stepExplore(world, blankInput(), STEP);
    }
    return { screen: 'over', info: stateSummary(world) };
  }
  // start: the opening frame, ship at the gate, starseed lit, gardens dark.
  return { screen: 'title', info: stateSummary(world) };
}

// ---------------------------------------------------------------------------
// Autosim scenarios, run in Node by the build's validation script.
// Each returns a small object the validator prints and asserts on.
// ---------------------------------------------------------------------------

/** A full winning run, flown by the pilot. */
export function simWin(seed) {
  const world = createWorld(seed);
  const { steps } = runPilotUntil(world, (s) => s.won || s.lost, 360 * 60);
  return { scenario: 'win', steps, seconds: Math.round(world.elapsed), ...stateSummary(world) };
}

/** No input at all: the eclipse must arrive and the run must end lost. */
export function simTimeout(seed) {
  const world = createWorld(seed);
  let steps = 0;
  while (!world.lost && steps < 400 * 60) {
    stepFlight(world, blankInput(), STEP);
    stepExplore(world, blankInput(), STEP);
    steps += 1;
  }
  return { scenario: 'timeout', steps, seconds: Math.round(world.elapsed), ...stateSummary(world) };
}

/** Hull at 5, flown straight into the nearest rock until the hull gives out. */
export function simHullLoss(seed) {
  const world = createWorld(seed);
  world.hull = 5;
  let steps = 0;
  while (!world.lost && steps < 120 * 60) {
    const rock = world.debris[0];
    const input = blankInput();
    if (world.ship.x < rock.x) input.right = true;
    else input.left = true;
    if (world.ship.y < rock.y) input.down = true;
    else input.up = true;
    stepFlight(world, input, STEP);
    stepExplore(world, input, STEP);
    steps += 1;
  }
  return { scenario: 'hull-loss', steps, seconds: Math.round(world.elapsed), ...stateSummary(world) };
}

/** Fly partway, restart, and confirm the world is fresh again. */
export function simRestart(seed) {
  const world = createWorld(seed);
  runPilotUntil(world, (s) => s.beacons >= 1, 360 * 60);
  const before = stateSummary(world);
  resetWorld(world);
  const after = stateSummary(world);
  return {
    scenario: 'restart',
    before,
    after,
    fresh: after.fuel === 80 && after.hull === 100 && after.beacons === 0 && !after.won && !after.lost,
  };
}

/** Burn the tank dry, then confirm the ship can still recover and fly. */
export function simFuelOut(seed) {
  const world = createWorld(seed);
  let steps = 0;
  const burn = blankInput();
  burn.right = true;
  while (world.fuel > 0 && steps < 300 * 60) {
    stepFlight(world, burn, STEP);
    stepExplore(world, burn, STEP);
    steps += 1;
  }
  const emptyFuel = world.fuel;
  const emptyHull = world.hull;
  // Coast with no input: the solar trickle must refill the tank to 20.
  let recovered = false;
  for (let i = 0; i < 120 * 60 && !recovered; i += 1) {
    stepFlight(world, blankInput(), STEP);
    stepExplore(world, blankInput(), STEP);
    if (world.fuel >= 20) recovered = true;
  }
  // And the ship must be able to thrust again after recovering. (Thrust
  // left: the burn phase ends at the map's right edge, so right is blocked.)
  const moved = (() => {
    const x0 = world.ship.x;
    const left = blankInput();
    left.left = true;
    for (let i = 0; i < 60; i += 1) {
      stepFlight(world, left, STEP);
      stepExplore(world, left, STEP);
    }
    return Math.abs(world.ship.x - x0) > 10;
  })();
  return {
    scenario: 'fuel-out',
    steps,
    emptyFuel: Math.round(emptyFuel * 100) / 100,
    emptyHull: Math.floor(emptyHull),
    recovered,
    fuelAfterRecovery: Math.round(world.fuel * 10) / 10,
    canThrustAgain: moved,
    lost: world.lost,
  };
}

/** Take one salvage cache twice: the second take must give nothing. */
export function simSalvageRepeat(seed) {
  const world = createWorld(seed);
  const cache = world.sites.find((s) => s.kind === 'salvage');
  world.ship.x = cache.x;
  world.ship.y = cache.y;
  world.fuel = 50;
  const take = blankInput();
  take.interactPressed = true;
  stepFlight(world, take, STEP);
  stepExplore(world, take, STEP);
  const afterFirst = { fuel: Math.round(world.fuel), taken: world.salvageTaken };
  stepFlight(world, take, STEP);
  stepExplore(world, take, STEP);
  const afterSecond = { fuel: Math.round(world.fuel), taken: world.salvageTaken };
  return { scenario: 'salvage-repeat', afterFirst, afterSecond, noDoubleTake: afterFirst.taken === 1 && afterSecond.taken === 1 && afterFirst.fuel === afterSecond.fuel };
}

/** Every key at once: the sim must stay sane, never NaN, never crash. */
export function simSimultaneousKeys(seed) {
  const world = createWorld(seed);
  const all = {
    up: true, down: true, left: true, right: true, brake: true,
    interact: true, interactPressed: true, choicePressed: true, burstPressed: true,
  };
  for (let i = 0; i < 600; i += 1) {
    stepFlight(world, all, STEP);
    stepExplore(world, all, STEP);
  }
  const sane =
    Number.isFinite(world.ship.x) && Number.isFinite(world.ship.y) &&
    Number.isFinite(world.fuel) && Number.isFinite(world.hull) &&
    world.fuel >= 0 && world.hull >= 0;
  return { scenario: 'simultaneous-keys', steps: 600, sane, ...stateSummary(world) };
}

export { createWorld };
