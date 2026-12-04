// DAWN TENDER — HUD: the top resource bar, the bottom discovery log, the
// contextual prompt, and the title / pause / results panels. All text is
// drawn on the same canvas as the game, in type large enough to read when
// the screenshot is shrunk to a contact sheet: resource figures 56 px,
// result words 56 px, labels 36 px.

import { FIELD } from './world.js';
import { finalScore, objectiveLine } from './exploration.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

function formatTime(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** The top bar: FUEL, HULL, BEACONS, ECLIPSE and SCORE, all in large type. */
export function drawHud(ctx, state) {
  ctx.fillStyle = 'rgba(7, 11, 24, 0.82)';
  ctx.fillRect(0, 0, FIELD.width, 76);
  ctx.fillStyle = '#24304e';
  ctx.fillRect(0, 76, FIELD.width, 2);

  const fuelColour = state.fuel < 20 ? '#ff6f61' : '#f2ead8';
  const hullColour = state.hull < 30 ? '#ff6f61' : '#f2ead8';
  const timeColour = state.timeLeft < 60 ? '#ff6f61' : '#f2ead8';

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  // FUEL — label above the figure, with a clear gap (the 52 px figures
  // rise ~37 px above their baseline; the label sits at y=22).
  ctx.fillStyle = '#9aa7c4';
  ctx.font = 'bold 20px ' + FONT;
  ctx.fillText('FUEL', 24, 22);
  ctx.fillStyle = fuelColour;
  ctx.font = 'bold 52px ' + FONT;
  ctx.fillText(String(Math.floor(state.fuel)), 24, 70);
  // HULL
  ctx.fillStyle = '#9aa7c4';
  ctx.font = 'bold 20px ' + FONT;
  ctx.fillText('HULL', 190, 22);
  ctx.fillStyle = hullColour;
  ctx.font = 'bold 52px ' + FONT;
  ctx.fillText(String(Math.floor(state.hull)), 190, 70);
  // BEACONS
  ctx.fillStyle = '#9aa7c4';
  ctx.font = 'bold 20px ' + FONT;
  ctx.fillText('BEACONS', 356, 22);
  ctx.fillStyle = '#ffbf4d';
  ctx.font = 'bold 52px ' + FONT;
  ctx.fillText(`${state.beacons}/3`, 356, 70);
  // ECLIPSE countdown
  ctx.fillStyle = '#9aa7c4';
  ctx.font = 'bold 20px ' + FONT;
  ctx.fillText('ECLIPSE IN', 560, 22);
  ctx.fillStyle = timeColour;
  ctx.font = 'bold 52px ' + FONT;
  ctx.fillText(formatTime(state.timeLeft), 560, 70);
  // Objective, right-aligned.
  ctx.textAlign = 'right';
  ctx.fillStyle = '#9aa7c4';
  ctx.font = 'bold 20px ' + FONT;
  ctx.fillText('OBJECTIVE', FIELD.width - 24, 22);
  ctx.fillStyle = '#57e6d4';
  ctx.font = 'bold 26px ' + FONT;
  ctx.fillText(objectiveLine(state), FIELD.width - 24, 66);
  ctx.textAlign = 'left';
}

/** The bottom bar: the discovery log, newest entries last, plus the prompt. */
export function drawLog(ctx, state, prompt) {
  ctx.fillStyle = 'rgba(7, 11, 24, 0.82)';
  ctx.fillRect(0, 432, FIELD.width, 48);
  ctx.fillStyle = '#24304e';
  ctx.fillRect(0, 432, FIELD.width, 2);
  ctx.fillStyle = '#9aa7c4';
  ctx.font = 'bold 16px ' + FONT;
  ctx.fillText('LOG', 24, 462);
  const entries = state.log.slice(-3);
  ctx.font = '19px ' + FONT;
  entries.forEach((entry, index) => {
    // Truncate each entry to its column so long discoveries never run
    // into the next column or off the right edge.
    let text = entry;
    while (text.length > 1 && ctx.measureText(text + '\u2026').width > 370) {
      text = text.slice(0, -1);
    }
    if (text !== entry) text += '\u2026';
    ctx.fillStyle = index === entries.length - 1 ? '#f2ead8' : '#9aa7c4';
    ctx.fillText(text, 90 + index * 400, 462);
  });
  if (prompt) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#57e6d4';
    ctx.font = 'bold 20px ' + FONT;
    ctx.fillText(prompt, FIELD.width - 24, 462);
    ctx.textAlign = 'left';
  }
}

/** The title panel: the name, the goal in one line, START and the controls. */
export function drawTitle(ctx) {
  ctx.fillStyle = 'rgba(7, 11, 24, 0.66)';
  ctx.fillRect(0, 76, FIELD.width, 356);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f2ead8';
  ctx.font = 'bold 72px ' + FONT;
  ctx.fillText('DAWN TENDER', FIELD.width / 2, 190);
  ctx.fillStyle = '#ffbf4d';
  ctx.font = 'bold 32px ' + FONT;
  ctx.fillText('LIGHT 3 BEACONS. RETURN HOME.', FIELD.width / 2, 238);
  ctx.fillStyle = '#9aa7c4';
  ctx.font = '22px ' + FONT;
  ctx.fillText('Carry the last starseed across a dark system before the eclipse.', FIELD.width / 2, 272);
  // START button (its rect is shared with input handling in game.js).
  ctx.fillStyle = '#ffbf4d';
  ctx.fillRect(540, 296, 200, 56);
  ctx.fillStyle = '#1a1206';
  ctx.font = 'bold 34px ' + FONT;
  ctx.fillText('START', FIELD.width / 2, 335);
  ctx.fillStyle = '#cdd8f2';
  ctx.font = '20px ' + FONT;
  ctx.fillText('WASD / ARROWS fly   SPACE brake   E scan + dock   SHIFT burst   M mute', FIELD.width / 2, 392);
  ctx.textAlign = 'left';
}

/** The pause panel: resume and restart, both clickable. */
export function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(7, 11, 24, 0.72)';
  ctx.fillRect(0, 76, FIELD.width, 356);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f2ead8';
  ctx.font = 'bold 56px ' + FONT;
  ctx.fillText('PAUSED', FIELD.width / 2, 220);
  ctx.fillStyle = '#ffbf4d';
  ctx.fillRect(490, 260, 300, 56);
  ctx.fillStyle = '#1a1206';
  ctx.font = 'bold 30px ' + FONT;
  ctx.fillText('RESUME', FIELD.width / 2, 298);
  ctx.fillStyle = '#24304e';
  ctx.fillRect(490, 330, 300, 56);
  ctx.fillStyle = '#f2ead8';
  ctx.fillText('RESTART', FIELD.width / 2, 368);
  ctx.textAlign = 'left';
}

/** The results panel: win or lose, the score large, the breakdown, PLAY AGAIN. */
export function drawResults(ctx, state) {
  ctx.fillStyle = 'rgba(7, 11, 24, 0.78)';
  ctx.fillRect(0, 76, FIELD.width, 356);
  ctx.textAlign = 'center';
  const won = state.won;
  ctx.fillStyle = won ? '#ffbf4d' : '#ff6f61';
  ctx.font = 'bold 56px ' + FONT;
  ctx.fillText(won ? 'DAWN RESTORED' : state.loseReason, FIELD.width / 2, 168);
  ctx.fillStyle = '#f2ead8';
  ctx.font = 'bold 64px ' + FONT;
  ctx.fillText(`SCORE ${finalScore(state)}`, FIELD.width / 2, 244);
  const beaconPoints = state.beacons * 150;
  const salvagePoints = state.salvageTaken * 100;
  const hullPoints = Math.round(state.hull) * 2;
  const timePoints = Math.round(state.timeLeft) * 2;
  ctx.fillStyle = '#cdd8f2';
  ctx.font = '24px ' + FONT;
  ctx.fillText(
    `${won ? 'WIN 1000' : 'WIN 0'}  +  BEACONS ${beaconPoints}  +  SALVAGE ${salvagePoints}  +  HULL ${hullPoints}  +  TIME ${timePoints}`,
    FIELD.width / 2,
    286,
  );
  ctx.fillStyle = '#9aa7c4';
  ctx.font = '22px ' + FONT;
  ctx.fillText(
    `BEACONS ${state.beacons}/3    FUEL ${Math.floor(state.fuel)}    HULL ${Math.floor(state.hull)}    TIME LEFT ${formatTime(state.timeLeft)}`,
    FIELD.width / 2,
    320,
  );
  ctx.fillStyle = '#ffbf4d';
  ctx.fillRect(520, 344, 240, 56);
  ctx.fillStyle = '#1a1206';
  ctx.font = 'bold 30px ' + FONT;
  ctx.fillText('PLAY AGAIN', FIELD.width / 2, 382);
  ctx.textAlign = 'left';
}

/** Button rectangles, in canvas coordinates, shared with the click handler. */
export const BUTTONS = {
  start: { x: 540, y: 296, width: 200, height: 56 },
  resume: { x: 490, y: 260, width: 300, height: 56 },
  restart: { x: 490, y: 330, width: 300, height: 56 },
  playAgain: { x: 520, y: 344, width: 240, height: 56 },
};
