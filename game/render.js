// DAWN TENDER — render: everything the eye sees, drawn procedurally on one
// canvas. No images, no assets, no network: stars, gardens, the tug, the
// starseed glow, storm bands and the safe lane are all canvas shapes.
// The renderer only reads the world state; it never changes it.

import { FIELD, GATE, SAFE_LANE, distance } from './world.js';
import { inStorm } from './flight.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Colours: near-black navy space, ivory ship and text, amber starseed. */
export const PALETTE = {
  space: '#070b18',
  spaceEdge: '#0b1226',
  ivory: '#f2ead8',
  muted: '#9aa7c4',
  amber: '#ffbf4d',
  cyan: '#57e6d4',
  coral: '#ff6f61',
  panel: '#101a30',
};

function circle(ctx, x, y, radius) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function ring(ctx, x, y, radius, width, colour) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke();
}

/** The backdrop: a navy gradient, seeded stars, and a faint nebula wash. */
function drawBackdrop(ctx, state) {
  const gradient = ctx.createLinearGradient(0, 0, 0, FIELD.height);
  gradient.addColorStop(0, PALETTE.spaceEdge);
  gradient.addColorStop(1, PALETTE.space);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  for (const star of state.stars) {
    const twinkle = 0.45 + 0.35 * Math.sin(state.elapsed * 1.4 + star.twinkle);
    ctx.globalAlpha = twinkle;
    ctx.fillStyle = '#cdd8f2';
    ctx.fillRect(star.x, star.y, star.size, star.size);
  }
  ctx.globalAlpha = 1;
  const nebula = ctx.createRadialGradient(980, 120, 20, 980, 120, 320);
  nebula.addColorStop(0, 'rgba(87, 230, 212, 0.05)');
  nebula.addColorStop(1, 'rgba(87, 230, 212, 0)');
  ctx.fillStyle = nebula;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
}

/** Storm bands: translucent coral walls with a drifting edge. */
function drawBands(ctx, state) {
  for (const band of state.bands) {
    if (!band.active) continue;
    ctx.fillStyle = 'rgba(255, 111, 97, 0.13)';
    ctx.fillRect(band.x0, 84, band.x1 - band.x0, 340);
    ctx.fillStyle = 'rgba(255, 111, 97, 0.5)';
    ctx.fillRect(band.x0, 84, 2, 340);
    ctx.fillRect(band.x1 - 2, 84, 2, 340);
    ctx.fillStyle = '#ff8d80';
    ctx.font = 'bold 15px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText('STORM', (band.x0 + band.x1) / 2, 104);
  }
  if (state.forecastBand >= 0) {
    const band = state.bands[state.forecastBand];
    const blink = Math.floor(state.elapsed * 4) % 2 === 0;
    ctx.fillStyle = blink ? 'rgba(255, 111, 97, 0.22)' : 'rgba(255, 111, 97, 0.08)';
    ctx.fillRect(band.x0, 84, band.x1 - band.x0, 340);
    ctx.fillStyle = '#ffb3ab';
    ctx.font = 'bold 17px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText('STORM INCOMING', (band.x0 + band.x1) / 2, 120);
  }
}

/** The Glassroot safe lane, once revealed: a cyan corridor across the map. */
function drawSafeLane(ctx, state) {
  if (!state.upgrades.glassroot) return;
  ctx.fillStyle = 'rgba(87, 230, 212, 0.10)';
  ctx.fillRect(SAFE_LANE.x0, SAFE_LANE.y - SAFE_LANE.half, SAFE_LANE.x1 - SAFE_LANE.x0, SAFE_LANE.half * 2);
  ctx.setLineDash([10, 8]);
  ctx.strokeStyle = 'rgba(87, 230, 212, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(SAFE_LANE.x0, SAFE_LANE.y - SAFE_LANE.half);
  ctx.lineTo(SAFE_LANE.x1, SAFE_LANE.y - SAFE_LANE.half);
  ctx.moveTo(SAFE_LANE.x0, SAFE_LANE.y + SAFE_LANE.half);
  ctx.lineTo(SAFE_LANE.x1, SAFE_LANE.y + SAFE_LANE.half);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = PALETTE.cyan;
  ctx.font = 'bold 15px ' + FONT;
  ctx.textAlign = 'left';
  ctx.fillText('SAFE LANE', SAFE_LANE.x0 + 8, SAFE_LANE.y - SAFE_LANE.half - 6);
}

/** Debris rocks: dark polygons with a coral rim light. */
function drawDebris(ctx, state) {
  for (const rock of state.debris) {
    ctx.save();
    ctx.translate(rock.x, rock.y);
    ctx.rotate(rock.spin);
    ctx.fillStyle = '#3a4157';
    ctx.beginPath();
    for (let i = 0; i < 7; i += 1) {
      const angle = (i / 7) * Math.PI * 2;
      const r = rock.radius * (0.8 + 0.25 * Math.sin(i * 2.7));
      if (i === 0) ctx.moveTo(Math.cos(angle) * r, Math.sin(angle) * r);
      else ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 111, 97, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }
}

/** One garden: a giant orbital terrarium, dark until its beacon burns. */
function drawGarden(ctx, site, state) {
  const lit = site.beacon;
  const accent = site.accent;
  ctx.save();
  ctx.translate(site.x, site.y);
  if (lit) {
    const glow = ctx.createRadialGradient(0, 0, 10, 0, 0, site.radius + 90);
    glow.addColorStop(0, accent + '55');
    glow.addColorStop(1, accent + '00');
    ctx.fillStyle = glow;
    ctx.fillRect(-site.radius - 95, -site.radius - 95, (site.radius + 95) * 2, (site.radius + 95) * 2);
  }
  // The terrarium dome.
  ctx.beginPath();
  ctx.arc(0, 0, site.radius, 0, Math.PI * 2);
  ctx.fillStyle = lit ? '#1d2f45' : '#131c2e';
  ctx.fill();
  ctx.strokeStyle = lit ? accent : '#4a5878';
  ctx.lineWidth = lit ? 4 : 2.5;
  ctx.stroke();
  // The growth inside: branching roots, sail leaves, or ember rings.
  ctx.strokeStyle = lit ? accent : '#3a4763';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  if (site.id === 'glassroot') {
    for (let i = -2; i <= 2; i += 1) {
      ctx.beginPath();
      ctx.moveTo(i * 12, 30);
      ctx.quadraticCurveTo(i * 18, 0, i * 26, -34);
      ctx.stroke();
    }
  } else if (site.id === 'sailmoss') {
    for (let i = 0; i < 5; i += 1) {
      const angle = (i / 5) * Math.PI * 2 + 0.4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(Math.cos(angle) * 26, Math.sin(angle) * 26, Math.cos(angle) * 42, Math.sin(angle) * 42);
      ctx.stroke();
    }
  } else {
    for (const r of [16, 30, 44]) ring(ctx, 0, 0, r, 3, lit ? accent : '#3a4763');
  }
  // The beacon core.
  ctx.fillStyle = lit ? accent : '#2c3852';
  circle(ctx, 0, 0, lit ? 10 : 7);
  if (lit) {
    ctx.fillStyle = '#ffffff';
    circle(ctx, 0, 0, 4);
  }
  ctx.restore();
  // Name and scan ring.
  ctx.fillStyle = lit ? accent : '#8b98b8';
  ctx.font = 'bold 20px ' + FONT;
  ctx.textAlign = 'center';
  ctx.fillText(site.name, site.x, site.y + site.radius + 24);
  if (!site.scanned) {
    ctx.setLineDash([6, 6]);
    ring(ctx, site.x, site.y, 120, 2, 'rgba(242, 234, 216, 0.35)');
    ctx.setLineDash([]);
  }
  if (site.beacon) {
    ctx.fillStyle = accent;
    ctx.font = 'bold 16px ' + FONT;
    ctx.fillText('BEACON LIT', site.x, site.y + site.radius + 44);
  }
}

/** The Cradle Gate: a ringed arch the run starts and ends at. */
function drawGate(ctx, site, state) {
  ctx.save();
  ctx.translate(site.x, site.y);
  const lit = state.beacons === 3 || state.won;
  const glow = ctx.createRadialGradient(0, 0, 8, 0, 0, 110);
  glow.addColorStop(0, lit ? 'rgba(255, 191, 77, 0.35)' : 'rgba(255, 191, 77, 0.12)');
  glow.addColorStop(1, 'rgba(255, 191, 77, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-115, -115, 230, 230);
  ring(ctx, 0, 0, 46, 5, lit ? PALETTE.amber : '#8a7440');
  ring(ctx, 0, 0, 34, 2, 'rgba(242, 234, 216, 0.5)');
  ctx.fillStyle = lit ? PALETTE.amber : '#c9a45c';
  ctx.font = 'bold 13px ' + FONT;
  ctx.textAlign = 'center';
  ctx.fillText('HOME', 0, 4);
  ctx.restore();
  ctx.fillStyle = '#d9c48f';
  ctx.font = 'bold 20px ' + FONT;
  ctx.textAlign = 'center';
  ctx.fillText('CRADLE GATE', site.x, site.y + 72);
}

/** A salvage cache: a small drifting crate, dim once taken. */
function drawSalvage(ctx, site) {
  if (site.taken) return;
  ctx.save();
  ctx.translate(site.x, site.y);
  ctx.rotate(0.3);
  ctx.fillStyle = '#22314f';
  ctx.fillRect(-13, -13, 26, 26);
  ctx.strokeStyle = '#8fd0ff';
  ctx.lineWidth = 2;
  ctx.strokeRect(-13, -13, 26, 26);
  ctx.fillStyle = '#8fd0ff';
  ctx.font = 'bold 15px ' + FONT;
  ctx.textAlign = 'center';
  ctx.fillText('+', 0, 5);
  ctx.restore();
  ctx.fillStyle = '#8fd0ff';
  ctx.font = 'bold 15px ' + FONT;
  ctx.textAlign = 'center';
  ctx.fillText('SALVAGE', site.x, site.y + 30);
}

/** The tug: an ivory hull with an amber starseed tethered behind it. The
 * drawing is scaled 1.8x so the ship reads at least 64 px long on a
 * 1280x480 frame; the collision radius stays 14, keeping hits forgiving. */
function drawShip(ctx, state) {
  const ship = state.ship;
  const blink = ship.invulnerable > 0 && Math.floor(state.elapsed * 12) % 2 === 0;
  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.scale(1.8, 1.8);
  // The starseed: a warm light trailing the tug.
  const seedX = -Math.cos(ship.angle) * 26;
  const seedY = -Math.sin(ship.angle) * 26;
  const glow = ctx.createRadialGradient(seedX, seedY, 2, seedX, seedY, 34);
  glow.addColorStop(0, 'rgba(255, 191, 77, 0.8)');
  glow.addColorStop(1, 'rgba(255, 191, 77, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(seedX - 36, seedY - 36, 72, 72);
  ctx.strokeStyle = 'rgba(255, 191, 77, 0.6)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(seedX, seedY);
  ctx.stroke();
  ctx.fillStyle = PALETTE.amber;
  circle(ctx, seedX, seedY, 6);
  ctx.fillStyle = '#fff3d0';
  circle(ctx, seedX, seedY, 2.5);
  // The hull.
  ctx.rotate(ship.angle);
  if (!blink) {
    ctx.fillStyle = PALETTE.ivory;
    ctx.beginPath();
    ctx.moveTo(20, 0);
    ctx.lineTo(-12, -11);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-12, 11);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2b3a5c';
    ctx.fillRect(-2, -4, 8, 8);
    // Engine flare while thrusting.
    if (state.thrusting) {
      ctx.fillStyle = PALETTE.cyan;
      ctx.beginPath();
      ctx.moveTo(-12, -5);
      ctx.lineTo(-26, 0);
      ctx.lineTo(-12, 5);
      ctx.closePath();
      ctx.fill();
    }
  }
  if (ship.burstFlash > 0) {
    ctx.strokeStyle = `rgba(183, 156, 255, ${ship.burstFlash})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 30, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  // Docking progress ring, held-E progress made visible.
  if (state.dockTarget) {
    ctx.save();
    ctx.strokeStyle = PALETTE.cyan;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, 30, -Math.PI / 2, -Math.PI / 2 + state.dockProgress * Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = PALETTE.cyan;
    ctx.font = 'bold 16px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText('DOCKING', ship.x, ship.y - 40);
    ctx.restore();
  }
  // Scan flash and beacon rings.
  if (state.scanFlash > 0) {
    ctx.save();
    ctx.globalAlpha = state.scanFlash;
    ring(ctx, ship.x, ship.y, 120 - (0.8 - state.scanFlash) * 60, 3, PALETTE.cyan);
    ctx.restore();
  }
  for (const ringState of state.beaconRings) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - ringState.age / 2.5);
    ring(ctx, ringState.x, ringState.y, 60 + ringState.age * 90, 4, ringState.accent);
    ctx.restore();
  }
  // The navigation marker, set by clicking a site.
  if (state.marked) {
    ctx.save();
    ctx.setLineDash([8, 8]);
    ctx.strokeStyle = 'rgba(242, 234, 216, 0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y);
    ctx.lineTo(state.marked.x, state.marked.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ring(ctx, state.marked.x, state.marked.y, 14, 2, PALETTE.ivory);
    ctx.restore();
  }
}

/** A big centre announcement: discoveries land in large type. */
function drawBanner(ctx, state) {
  if (!state.banner || state.bannerTimer <= 0) return;
  const alpha = Math.min(1, state.bannerTimer);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.font = 'bold 40px ' + FONT;
  ctx.fillStyle = 'rgba(7, 11, 24, 0.72)';
  const width = ctx.measureText(state.banner).width + 48;
  ctx.fillRect((FIELD.width - width) / 2, 176, width, 58);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText(state.banner, FIELD.width / 2, 218);
  ctx.restore();
}

/**
 * Paint one frame. `screen` is one of the SCREEN_* constants; the title and
 * results screens draw the live map underneath a compact panel.
 */
export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  function draw(state, screen) {
    ctx.clearRect(0, 0, FIELD.width, FIELD.height);
    drawBackdrop(ctx, state);
    drawSafeLane(ctx, state);
    drawBands(ctx, state);
    drawDebris(ctx, state);
    for (const site of state.sites) {
      if (site.kind === 'gate') drawGate(ctx, site, state);
      else if (site.kind === 'garden') drawGarden(ctx, site, state);
      else drawSalvage(ctx, site);
    }
    drawShip(ctx, state);
    drawBanner(ctx, state);
    // A storm warning strip while the ship is exposed.
    if (screen === SCREEN_PLAY && inStorm(state)) {
      ctx.fillStyle = 'rgba(255, 111, 97, 0.9)';
      ctx.font = 'bold 18px ' + FONT;
      ctx.textAlign = 'center';
      ctx.fillText('IN THE STORM \u2014 HULL DRAINING', FIELD.width / 2, 100);
    }
  }
  return { draw, ctx };
}

/** Straight-line distance, shared with the HUD's nearest-site prompt. */
export { distance };
