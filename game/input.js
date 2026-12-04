// DAWN TENDER — input: keyboard flight controls and pointer clicks.
// Held keys give a steering direction; one-shot presses (scan, dock choice,
// burst, pause, restart) are queued as flags and taken once by the loop, so
// a press between two frames is never lost and never counted twice.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MUTE = 8;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const BRAKE = new Set(['Space']);
const INTERACT = new Set(['KeyE']);
const CHOICE = new Set(['KeyQ']);
const BURST = new Set(['ShiftLeft', 'ShiftRight']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['Escape', 'KeyP']);
const RESTART = new Set(['KeyR']);
const MUTE = new Set(['KeyM']);

export function createInput(canvas) {
  const held = { up: false, down: false, left: false, right: false, brake: false, interact: false };
  let actions = 0;
  let interactPressed = false;
  let choicePressed = false;
  let burstPressed = false;
  let click = null;

  function onKeyDown(event) {
    if (UP.has(event.code)) held.up = true;
    else if (DOWN.has(event.code)) held.down = true;
    else if (LEFT.has(event.code)) held.left = true;
    else if (RIGHT.has(event.code)) held.right = true;
    else if (BRAKE.has(event.code)) held.brake = true;
    else if (INTERACT.has(event.code)) {
      held.interact = true;
      if (!event.repeat) interactPressed = true;
    } else if (CHOICE.has(event.code)) {
      if (!event.repeat) choicePressed = true;
    } else if (BURST.has(event.code)) {
      if (!event.repeat) burstPressed = true;
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else return;
    event.preventDefault();
  }

  function onKeyUp(event) {
    if (UP.has(event.code)) held.up = false;
    else if (DOWN.has(event.code)) held.down = false;
    else if (LEFT.has(event.code)) held.left = false;
    else if (RIGHT.has(event.code)) held.right = false;
    else if (BRAKE.has(event.code)) held.brake = false;
    else if (INTERACT.has(event.code)) held.interact = false;
  }

  function onBlur() {
    held.up = false;
    held.down = false;
    held.left = false;
    held.right = false;
    held.brake = false;
    held.interact = false;
  }

  function onPointerDown(event) {
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 1280;
    const y = ((event.clientY - rect.top) / rect.height) * 480;
    click = { x, y };
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('pointerdown', onPointerDown);
  document.addEventListener('visibilitychange', onBlur);

  return {
    /** The held-key state the sim reads each step. */
    read() {
      return {
        up: held.up,
        down: held.down,
        left: held.left,
        right: held.right,
        brake: held.brake,
        interact: held.interact,
        interactPressed,
        choicePressed,
        burstPressed,
      };
    },
    /** Clear the one-shot presses after the loop has read them. */
    clearOneShots() {
      interactPressed = false;
      choicePressed = false;
      burstPressed = false;
    },
    /** The one-shot menu actions since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The last pointer click in canvas coordinates, or null. */
    takeClick() {
      const taken = click;
      click = null;
      return taken;
    },
  };
}
