// DAWN TENDER — exploration: scanning, docking, beacons, salvage and the
// win/lose rules. Pure sim: it reads an input object and a world state and
// advances the discovery side of the game one fixed step.
//
// The loop a pilot follows: fly inside a site's scan ring and press E to
// learn what it is; fly slow and close and hold E for two seconds to dock;
// a garden's beacon lights, its upgrade lands, and the log records it.
// Three lit beacons, then dock at the Cradle Gate to bring the starseed home.

import {
  DOCK_HOLD_SECONDS,
  DOCK_RADIUS,
  DOCK_SPEED_MAX,
  ECLIPSE_SECONDS,
  FUEL_BEACON,
  FUEL_SCAN,
  SALVAGE_FUEL,
  SALVAGE_HULL,
  FUEL_MAX,
  HULL_MAX,
  SCAN_RADIUS,
  distance,
  siteNear,
} from './world.js';

/** Events exploration can report, as bit flags. */
export const EXPLORE_SCANNED = 1;
export const EXPLORE_BEACON = 2;
export const EXPLORE_SALVAGE = 4;
export const EXPLORE_WIN = 8;
export const EXPLORE_LOSE = 16;

function addLog(state, text) {
  state.log.push(text);
  if (state.log.length > 5) state.log.shift();
}

function announce(state, text, seconds) {
  state.banner = text;
  state.bannerTimer = seconds;
}

/** The score shown on the results screen. */
export function finalScore(state) {
  const winBonus = state.won ? 1000 : 0;
  return (
    winBonus +
    state.salvageTaken * 100 +
    state.beacons * 150 +
    Math.round(state.hull) * 2 +
    Math.round(state.timeLeft) * 2
  );
}

/**
 * One fixed step of exploration. `input.interactPressed` is a one-shot E
 * press (scan, or take a salvage cache); `input.interact` is E held (dock);
 * `input.choicePressed` is a one-shot Q press (take hull at a salvage cache).
 * Returns event flags; the caller owns the screen transitions.
 */
export function stepExplore(state, input, dt) {
  let events = 0;
  if (state.won || state.lost) return events;

  const ship = state.ship;
  const speed = Math.hypot(ship.vx, ship.vy);

  // Timers: the banner fades, the beacon rings expand, the scan flash fades.
  if (state.bannerTimer > 0) state.bannerTimer -= dt;
  if (state.bannerTimer <= 0) state.banner = '';
  if (state.scanFlash > 0) state.scanFlash -= dt;
  for (const ring of state.beaconRings) ring.age += dt;
  state.beaconRings = state.beaconRings.filter((ring) => ring.age < 2.5);

  // --- Scanning: E inside a site's ring reveals it and costs fuel. An
  // unscanned garden always wins the press over a salvage cache nearby,
  // so one press never spends itself on a crate when a garden is in reach. ---
  if (input.interactPressed) {
    const near = siteNear(state, SCAN_RADIUS);
    const garden = state.sites.find(
      (s) => s.kind === 'garden' && !s.scanned && distance(ship.x, ship.y, s.x, s.y) < SCAN_RADIUS,
    );
    if (garden && state.fuel >= FUEL_SCAN) {
      garden.scanned = true;
      state.fuel -= FUEL_SCAN;
      state.scanFlash = 0.8;
      addLog(state, `FOUND: ${garden.name}`);
      announce(state, `${garden.name} FOUND`, 2.5);
      events |= EXPLORE_SCANNED;
    } else if (near && !near.scanned && state.fuel >= FUEL_SCAN) {
      near.scanned = true;
      state.fuel -= FUEL_SCAN;
      state.scanFlash = 0.8;
      addLog(state, `FOUND: ${near.name}`);
      announce(state, `${near.name} FOUND`, 2.5);
      events |= EXPLORE_SCANNED;
    } else if (near && near.kind === 'salvage' && !near.taken) {
      near.taken = true;
      state.salvageTaken += 1;
      state.fuel = Math.min(FUEL_MAX, state.fuel + SALVAGE_FUEL);
      addLog(state, `SALVAGE: +${SALVAGE_FUEL} FUEL`);
      announce(state, `+${SALVAGE_FUEL} FUEL`, 2);
      events |= EXPLORE_SALVAGE;
    }
  }
  if (input.choicePressed) {
    const site = siteNear(state, SCAN_RADIUS);
    if (site && site.kind === 'salvage' && !site.taken) {
      site.taken = true;
      state.salvageTaken += 1;
      state.hull = Math.min(HULL_MAX, state.hull + SALVAGE_HULL);
      addLog(state, `SALVAGE: +${SALVAGE_HULL} HULL`);
      announce(state, `+${SALVAGE_HULL} HULL`, 2);
      events |= EXPLORE_SALVAGE;
    }
  }

  // --- Docking: slow, close, hold E. Gardens light their beacon; the gate
  // ends the run once all three beacons burn. ---
  const dockSite = siteNear(state, DOCK_RADIUS);
  const canDock =
    dockSite !== null &&
    dockSite.scanned &&
    speed < DOCK_SPEED_MAX &&
    ((dockSite.kind === 'garden' && !dockSite.beacon) ||
      (dockSite.kind === 'gate' && state.beacons === 3));
  if (canDock && input.interact) {
    if (state.dockTarget !== dockSite) {
      state.dockTarget = dockSite;
      state.dockProgress = 0;
    }
    state.dockProgress += dt / DOCK_HOLD_SECONDS;
    if (state.dockProgress >= 1) {
      state.dockProgress = 0;
      state.dockTarget = null;
      if (dockSite.kind === 'garden') {
        dockSite.beacon = true;
        state.beacons += 1;
        state.fuel = Math.max(0, state.fuel - FUEL_BEACON);
        state.upgrades[dockSite.upgrade] = true;
        state.beaconRings.push({ x: dockSite.x, y: dockSite.y, age: 0, accent: dockSite.accent });
        addLog(state, `FOUND: ${dockSite.name} \u2022 ${dockSite.discovery}`);
        announce(state, `${dockSite.name} \u2014 ${dockSite.discovery}`, 3);
        events |= EXPLORE_BEACON;
        if (state.beacons === 3) {
          addLog(state, 'ALL BEACONS LIT \u2014 RETURN TO CRADLE GATE');
          announce(state, 'ALL BEACONS LIT \u2014 GO HOME', 3);
        }
      } else {
        state.won = true;
        state.score = finalScore(state);
        addLog(state, 'DAWN RESTORED \u2014 THE STARSEED IS HOME');
        events |= EXPLORE_WIN;
      }
    }
  } else {
    state.dockTarget = null;
    state.dockProgress = 0;
  }

  // --- The clock and the two ways to lose. ---
  state.elapsed += dt;
  state.timeLeft = Math.max(0, ECLIPSE_SECONDS - state.elapsed);
  if (state.hull <= 0) {
    state.lost = true;
    state.loseReason = 'HULL LOST';
    state.score = finalScore(state);
    events |= EXPLORE_LOSE;
  } else if (state.timeLeft <= 0) {
    state.lost = true;
    state.loseReason = 'THE ECLIPSE CAME';
    state.score = finalScore(state);
    events |= EXPLORE_LOSE;
  }

  return events;
}

/** The next objective, as a short line for the HUD. */
export function objectiveLine(state) {
  if (state.won) return 'DAWN RESTORED';
  if (state.lost) return state.loseReason;
  if (state.beacons < 3) return `LIGHT ${3 - state.beacons} MORE BEACON${state.beacons === 2 ? '' : 'S'}`;
  return 'RETURN TO CRADLE GATE';
}
