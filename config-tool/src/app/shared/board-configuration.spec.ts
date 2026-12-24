import { BoardConfiguration, InputEvent, NO_INPUT } from './board-configuration';
import { getInputPills } from './input-features';
import { TextDecoder, TextEncoder } from 'util';

// jsdom has neither
Object.assign(globalThis, { TextDecoder, TextEncoder });

// The board's reply (Config::sendConfig) has its own layout: only the input settings
// matter here, the rest is filled with zeros.
function boardReply(set: (values: (number | string)[]) => void): string {
  const values: (number | string)[] = new Array<number>(831).fill(0);
  set(values);
  return [...values, 'E'].join(',');
}

describe('BoardConfiguration input settings', () => {
  it('writes the shifted actions and events where the firmware reads them', () => {
    const config = new BoardConfiguration();
    config.shiftRemap[0] = 30;
    config.shiftKeys[0][0] = 4;
    config.shiftKeys[3][31] = 5;
    config.eventButtons[0][InputEvent.PLUNGER_MAX] = 2;
    config.eventButtons[3][InputEvent.TILT_RIGHT] = 31;
    const bytes = config.toConfigBytes();
    expect(bytes.length).toBe(905);
    expect(bytes[716]).toBe(30);
    expect(bytes[748]).toBe(4);
    expect(bytes[875]).toBe(5);
    expect(bytes[876 + 1]).toBe(2);
    expect(bytes[903]).toBe(31);
    expect(bytes[904]).toBe(42);
  });

  it('reads them back from the board reply', () => {
    const config = BoardConfiguration.stringToConfig(boardReply(values => {
      values[346] = 32; // buttonRemap of input 1
      values[643] = 30;
      values[675 + 32] = 7;
      values[802] = 9;
      values[803 + 7] = 12;
      values[830] = 31;
    }));
    expect(config.buttonRemap[0]).toBe(32);
    expect(config.shiftRemap[0]).toBe(30);
    expect(config.shiftKeys[1][0]).toBe(7);
    expect(config.shiftKeys[3][31]).toBe(9);
    expect(config.eventButtons[1][InputEvent.PLUNGER_LAUNCH]).toBe(12);
    expect(config.eventButtons[3][InputEvent.TILT_RIGHT]).toBe(31);
  });

  it('converts a version 2 backup so every button keeps doing the same', () => {
    const buttonKeys = Array.from({ length: 32 }, (_, i) => i + 40);
    const buttonRemap = Array.from({ length: 32 }, (_, i) => i + 1);
    buttonRemap[0] = 7;
    buttonRemap[24] = 3;
    const config = BoardConfiguration.fromBackup({
      configVersion: 2, orientationRotation: 0, buttonKeys, buttonRemap, shiftButton: 1,
      buttonOption: 3, plungerLaunchButton: 15,
      tiltButton: 23, tiltButtonUp: 25, tiltButtonDown: 24, tiltButtonLeft: 26, tiltButtonRight: 27,
    });
    expect(config.buttonKeys[0]).toBe(46); // input 1 sent button 7 with button 7's key
    expect(config.shiftRemap.slice(3, 13)).toEqual([0, 3, 26, 27, 28, 29, 30, 31, 32, 0]);
    expect(config.shiftKeys[0][4]).toBe(42);
    expect(config.shiftKeys[0][5]).toBe(65);
    for (const events of config.eventButtons) {
      expect(events).toEqual([15, 15, 15, 25, 24, 26, 27]);
    }
    expect('tiltButton' in config).toBe(false);
  });

  it('drops the tilt buttons of a backup that had tilt turned off', () => {
    const config = BoardConfiguration.fromBackup({ configVersion: 2, tiltButton: 24, tiltButtonUp: 9 });
    expect(config.eventButtons[0]).toEqual([23, NO_INPUT, NO_INPUT, NO_INPUT, NO_INPUT, NO_INPUT, NO_INPUT]);
  });

  it('restores a current backup unchanged', () => {
    const config = new BoardConfiguration();
    config.shiftRemap[0] = 2;
    config.shiftKeys[2][0] = 11;
    config.eventButtons[1][InputEvent.TILT_UP] = 6;
    const restored = BoardConfiguration.fromBackup(JSON.parse(JSON.stringify(config)));
    expect(restored.toConfigBytes()).toEqual(config.toConfigBytes());
  });

  it('describes an input on its pills', () => {
    const config = new BoardConfiguration();
    config.shiftButton = 1;
    config.shiftRemap[0] = 30;
    config.shiftKeys[0][0] = 4;
    config.eventButtons[0][InputEvent.PLUNGER_MIN] = 0;
    const text = (input: number) => getInputPills(config, input, 0).map(p => p.text);
    expect(text(0)).toEqual(['Button 1', 'Shift: Key A', 'Plunger Min']);
    expect(text(1)).toEqual(['Button 2', 'Shift Button']);
    config.disableButtonPressWhenKeyboardEnabled = 2;
    expect(text(0)[1]).toBe('Shift: Button 30 + Key A');
  });
});
