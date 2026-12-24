import { BoardConfiguration } from './board-configuration';
import { INPUT_EVENTS } from './input-events';
import { getKeyName } from './key-mappings';
import { getIrButtonIndex, getNightModeButtonIndex } from './button-conflicts';

export const PHYSICAL_INPUT_COUNT = 24;

export function hasShiftButton(config: BoardConfiguration): boolean {
  return config.shiftButton < PHYSICAL_INPUT_COUNT;
}

export interface InputPill {
  text: string;
  kind: 'action' | 'shift' | 'event' | 'function';
  tooltip: string;
}

// What a press sends in the current button mode: with a key, "keyboard only" (1) leaves
// the gamepad button out
function describeAction(config: BoardConfiguration, button: number, key: number): string {
  if (key === 0) return `Button ${button}`;
  const keyText = `Key ${getKeyName(key)}`;
  return config.disableButtonPressWhenKeyboardEnabled === 1 ? keyText : `Button ${button} + ${keyText}`;
}

// The pills on an input's card: what it sends and every feature set up on it, for the
// given profile (0 = default).
export function getInputPills(config: BoardConfiguration, input: number, profile: number): InputPill[] {
  const pills: InputPill[] = [];

  const nightMode = getNightModeButtonIndex(config) === input;
  const buttonLock = config.buttonLockButton < 64 && config.buttonLockButton % 32 === input;
  if (nightMode) {
    pills.push({ text: 'Night Mode', kind: 'function', tooltip: 'Switches night mode, so it does not send its own button or key' });
  }
  if (buttonLock) {
    pills.push({ text: 'Button Lock', kind: 'function', tooltip: 'Switches the button lock, so it does not send its own button or key' });
  }
  if (!nightMode && !buttonLock) {
    pills.push({
      text: describeAction(config, config.buttonRemap[input], config.profileKeys(profile)[input]),
      kind: 'action',
      tooltip: 'What this input sends'
    });
  }

  if (config.shiftButton === input) {
    pills.push({ text: 'Shift Button', kind: 'shift', tooltip: 'Hold it to use the shifted action of the other inputs' });
  } else if (config.shiftRemap[input] > 0 && hasShiftButton(config)) {
    pills.push({
      text: `Shift: ${describeAction(config, config.shiftRemap[input], config.shiftKeys[profile][input])}`,
      kind: 'shift',
      tooltip: `What this input sends while the shift button (input ${config.shiftButton + 1}) is held`
    });
  }

  for (const info of INPUT_EVENTS) {
    if (config.eventButtons[profile][info.event] === input) {
      pills.push({ text: info.label, kind: 'event', tooltip: info.description });
    }
  }

  if (config.profileCount > 0 && config.profileSwitchButton === input) {
    pills.push({ text: 'Profile Switch', kind: 'function', tooltip: 'Switches between the input profiles' });
  }
  if (getIrButtonIndex(config) === input) {
    pills.push({ text: 'IR Trigger', kind: 'function', tooltip: 'Also sends the IR code' });
  }
  if (input < PHYSICAL_INPUT_COUNT && config.buttonKeyDebounce[input] > 0) {
    pills.push({ text: 'Debounce', kind: 'function', tooltip: 'Debounce is on for this input' });
  }
  return pills;
}
