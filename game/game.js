// DAWN TENDER — boot and the one loop: input is read every frame, the world
// advances in fixed 1/60 s steps, and the renderer paints what is there.
// The game moves between four screens: title, play, paused and results.
//
// ?shot=start|flight|discovery|victory (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot. The scenes come from the real sim (see replays.js).

import { STEP, createWorld, resetWorld, siteNear, SCAN_RADIUS, DOCK_RADIUS } from './world.js';
import { stepFlight, FLIGHT_HIT, FLIGHT_BURST } from './flight.js';
import { stepExplore, EXPLORE_BEACON, EXPLORE_SCANNED, EXPLORE_SALVAGE, EXPLORE_WIN, EXPLORE_LOSE } from './exploration.js';
import { createRenderer, SCREEN_TITLE, SCREEN_PLAY, SCREEN_PAUSED, SCREEN_OVER } from './render.js';
import { drawHud, drawLog, drawTitle, drawPaused, drawResults, BUTTONS } from './hud.js';
import { createInput, ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, ACTION_MUTE } from './input.js';
import { createAudio } from './audio.js';
import { stageShot, stateSummary } from './replays.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 1;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
const renderer = createRenderer(canvas);
const audio = createAudio();

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen);
    drawHud(renderer.ctx, world);
    drawLog(renderer.ctx, world, '');
    if (scene.screen === SCREEN_TITLE) drawTitle(renderer.ctx);
    else if (scene.screen === SCREEN_OVER) drawResults(renderer.ctx, world);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else {
      window.__shotReady = true;
      window.__dawnShot = scene.info;
    }
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    resetWorld(world);
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Light 3 beacons, then return to the Cradle Gate.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.won) audio.win();
    else audio.lose();
    announce(world.won ? `Dawn restored. Score ${world.score}.` : `${world.loseReason}. Score ${world.score}.`);
  }

  /** The contextual prompt: what E does right here, right now. */
  function prompt() {
    if (screen !== SCREEN_PLAY) return '';
    const ship = world.ship;
    const speed = Math.hypot(ship.vx, ship.vy);
    const near = siteNear(world, SCAN_RADIUS);
    if (near && near.kind === 'garden' && !near.scanned) return `E \u2014 SCAN ${near.name}`;
    if (near && near.kind === 'garden' && near.scanned && !near.beacon) {
      if (speed < 60 && Math.hypot(ship.x - near.x, ship.y - near.y) < DOCK_RADIUS) return 'HOLD E \u2014 DOCK + LIGHT BEACON';
      return 'SLOW DOWN + HOLD E TO DOCK';
    }
    if (near && near.kind === 'salvage' && !near.taken) return 'E +25 FUEL  \u2022  Q +30 HULL';
    if (near && near.kind === 'gate' && world.beacons === 3) return 'HOLD E \u2014 DOCK HOME';
    if (world.upgrades.sailmoss && ship.burstCooldown <= 0) return 'SHIFT \u2014 FREE BURST READY';
    return '';
  }

  function handleClick(click) {
    if (!click) return;
    audio.unlock();
    const inside = (rect) => click.x >= rect.x && click.x <= rect.x + rect.width && click.y >= rect.y && click.y <= rect.y + rect.height;
    if (screen === SCREEN_TITLE && inside(BUTTONS.start)) {
      startGame();
      return;
    }
    if (screen === SCREEN_PAUSED) {
      if (inside(BUTTONS.resume)) screen = SCREEN_PLAY;
      else if (inside(BUTTONS.restart)) startGame();
      return;
    }
    if (screen === SCREEN_OVER && inside(BUTTONS.playAgain)) {
      startGame();
      return;
    }
    if (screen === SCREEN_PLAY) {
      // Click a site to mark it for navigation; click elsewhere clears it.
      let best = null;
      let bestDist = Infinity;
      for (const candidate of world.sites) {
        const d = Math.hypot(click.x - candidate.x, click.y - candidate.y);
        if (d < 70 && d < bestDist) {
          best = candidate;
          bestDist = d;
        }
      }
      world.marked = best;
      if (best) announce(`Marked ${best.name}.`);
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM) {
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startGame();
      else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
    }
    if (actions & ACTION_RESTART && (screen === SCREEN_PLAY || screen === SCREEN_PAUSED || screen === SCREEN_OVER)) {
      startGame();
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      // The title backdrop lives: stars twinkle while the clock stays at 6:00.
      world.elapsed += STEP;
      return;
    }
    const held = input.read();
    const thrusting = held.up || held.down || held.left || held.right;
    world.thrusting = thrusting && world.fuel > 0;
    const flightEvents = stepFlight(world, held, STEP);
    const exploreEvents = stepExplore(world, held, STEP);
    input.clearOneShots();
    audio.setThrust(world.thrusting);
    if (flightEvents & FLIGHT_HIT) audio.hit();
    if (flightEvents & FLIGHT_BURST) audio.burst();
    if (exploreEvents & EXPLORE_SCANNED) audio.scan();
    if (exploreEvents & EXPLORE_SALVAGE) audio.salvage();
    if (exploreEvents & EXPLORE_BEACON) audio.beacon();
    if (exploreEvents & (EXPLORE_WIN | EXPLORE_LOSE)) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleClick(input.takeClick());
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world, screen);
    drawHud(renderer.ctx, world);
    drawLog(renderer.ctx, world, prompt());
    if (screen === SCREEN_TITLE) drawTitle(renderer.ctx);
    else if (screen === SCREEN_PAUSED) drawPaused(renderer.ctx);
    else if (screen === SCREEN_OVER) drawResults(renderer.ctx, world);
  }

  // Leaving the tab pauses a running game rather than letting the eclipse run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // A small handle for playtests: the live screen and a state summary.
  window.__dawn = {
    screen: () => screen,
    state: () => stateSummary(world),
  };

  announce('Dawn Tender. Press Space or click Start to play.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
