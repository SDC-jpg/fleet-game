// Touch screens (phones, tablets): the game shows on-screen controls instead of
// relying on keyboard and mouse. Detected from the device's main pointer being
// a finger; adding ?touch to the address forces them on (for testing on a PC).

import { saveSetting } from './settings';

/** Set once your first run has ended: the Move and Attack fields' outlines and labels (TouchControls.tsx) aren't shown any more. */
export const TOUCH_HINTS_SETTING = 'fleet-game.touch-hints-done';
export const markTouchHintsDone = () => saveSetting(TOUCH_HINTS_SETTING, '1');

export const IS_TOUCH_DEVICE =
  typeof window !== 'undefined' &&
  (new URLSearchParams(window.location.search).has('touch') || window.matchMedia('(pointer: coarse) and (hover: none)').matches);

/** What the on-screen controls are doing right now (read by Game.readControls). */
export interface TouchState {
  /** Thumbstick, -1..1 each way (0, 0 = let go). */
  stickX: number;
  stickY: number;
  /** Attack field held: fires, and the ship faces the aim. */
  attack: boolean;
  /** Attack field drag, -1..1 each way (0, 0 = not dragged: keep the last aim). */
  aimX: number;
  aimY: number;
  defend: boolean;
  boost: boolean;
  /** Presses not yet used by the game (dash and defence fire once per press). */
  dashPresses: number;
  defendPresses: number;
}

export const newTouchState = (): TouchState => ({ stickX: 0, stickY: 0, attack: false, aimX: 0, aimY: 0, defend: false, boost: false, dashPresses: 0, defendPresses: 0 });
