// Plunger and accelerometer events that press an input. The order is the index in
// BoardConfiguration.eventButtons, shared with input_event in the firmware's Enums.h.
export enum InputEvent {
  PLUNGER_LAUNCH = 0,
  PLUNGER_MAX = 1,
  PLUNGER_MIN = 2,
  TILT_UP = 3,
  TILT_DOWN = 4,
  TILT_LEFT = 5,
  TILT_RIGHT = 6,
}
export const INPUT_EVENT_COUNT = 7;
export const PROFILE_COUNT = 4;
export const NO_INPUT = 255; // an event that presses nothing

export class BoardConfiguration {
  // Version of the .pinc backup format. Backups from the original PinOne tool have none
  // (see fromBackup). Local-only, never sent to the board.
  static readonly CONFIG_VERSION = 3;
  configVersion: number = BoardConfiguration.CONFIG_VERSION;
  // Outputs 1-15 default to type 1 with the PWM-disabled bit (0x08) set, i.e. on/off only
  toySpecialOption: number[] = [
    9,
    9,
    9,
    9,
    9,
    9,
    9,
    9,
    9,
    9,
    9,
    9,
    9,
    9,
    9,
    2,
    2,
    2,
    2,
    2,
    2,
    2,
    2,
    2,
    2,
    2,
    2,
    2,
    2,
    2,
    2,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0
  ]
  turnOffState: number[] = new Array(63).fill(0);
  maxOutputState: number[] = new Array(63).fill(255);
  maxOutputTime: number[] = new Array(63).fill(0);
  plungerMax: number = 2716;  // mV
  plungerMin: number = 197;   // mV
  plungerMid: number = 655;   // mV
  solenoidButtonMap: number[] = [1,3,0,0]
  solenoidOutputMap: number[] = [1,2,0,0]
  // Bit 4 = pins facing up, bit 8 = mounted on side. The low two bits mirror the
  // nearest 90 degree orientation for older firmware.
  orientation: number = 0;
  // Board rotation for the X/Y axes in 5 degree steps (0-71 = 0-355 degrees).
  // 0 = USB facing back, 18 = right, 36 = front, 54 = left.
  orientationRotation: number = 0;
  // Extra rotation applied to the Y (or Z, when mounted on side) axis only, in
  // 5 degree steps (0-71). Added on top of orientationRotation.
  axisRotationOffset: number = 0;
  // Button lock: while active, only the buttons in buttonLockAllowedButtons work.
  // Encoded like nightModeButton: 0-31 = active while held, 32-63 = press toggles,
  // 64+ = disabled.
  buttonLockButton: number = 255;
  // 0-based indexes of the buttons that stay active while locked (default: 1,2,3,4,9,23,24).
  buttonLockAllowedButtons: number[] = [0, 1, 2, 3, 8, 22, 23];
  // Runtime state reported by the board (not saved).
  buttonLockActive: boolean = false;
  accelerometer: boolean = true;
  accelerometerMultiplier: number = 0;
  accelerometerDeadZone: number = 150;
  accelerometerTilt: number = 5000;
  accelerometerMax: number = 6000;
  accelerometerTiltY: number = 5000;
  accelerometerMaxY: number = 6000;
  plungerAverageRead: number = 10;
  nightModeButton: number = 13;
  // Physical input (0-23) that acts as the shift button, 24 = none
  shiftButton: number = 3;
  // Gamepad button (1-32) each input sends while shift is held, 0 = no shifted action
  // (same as without shift). Shared by all profiles, like buttonRemap.
  shiftRemap: number[] = BoardConfiguration.defaultShiftRemap();
  // Keyboard key each input sends while shift is held, [profile][input], 0 = none
  shiftKeys: number[][] = Array.from({ length: PROFILE_COUNT }, () => new Array<number>(32).fill(0));
  // Input (0-31) each plunger / tilt event presses, [profile][InputEvent], NO_INPUT = none
  eventButtons: number[][] = Array.from({ length: PROFILE_COUNT }, () => BoardConfiguration.defaultEventButtons());
  // Keyboard key of each input in the default profile
  buttonKeys: number[] = new Array(32).fill(0);

  // Input profiles: profile 0 uses buttonKeys above. Keyboard keys (normal and shifted)
  // and plunger / tilt events are per profile; gamepad buttons, the shift button and
  // debounce are shared by all profiles.
  buttonKeyboardProfile2: number[] = new Array(32).fill(0);
  buttonKeyboardProfile3: number[] = new Array(32).fill(0);
  buttonKeyboardProfile4: number[] = new Array(32).fill(0);
  // Number of additional profiles enabled beyond the default (0-3). 0 disables switching.
  profileCount: number = 0;
  // 0-based button index that triggers profile switching (default: button 9, index 8).
  profileSwitchButton: number = 8;
  // Milliseconds the switch button must be held before switching; 0 = immediate on press.
  profileSwitchHoldTime: number = 5000;
  // Up to 4 output IDs (1-based, 0 = unused) to pulse when a profile becomes active.
  // Flattened [profile * 4 + slot], profile 0 = default profile.
  profileNotifyOutputs: number[] = new Array(16).fill(0);
  // Number of on/off pulses sent to the configured outputs for each profile.
  profileNotifyPulseCount: number[] = [3, 3, 3, 3];
  disableAccelOnPlungerMove: boolean = false;
  enablePlungerQuickRelease: number = 150;
  disablePlungerWhenNotInUse: boolean = false;
  // 1 = keyboard only (falls back to gamepad if no keyboard mapping), 2 = keyboard
  // AND gamepad simultaneously. Global setting, applies across all input profiles.
  disableButtonPressWhenKeyboardEnabled: number = 1;
  buttonKeyDebounce: number[] = new Array(24).fill(0);
  buttonDebounceCounter: number = 0;
  enablePlunger: boolean = true;
  tiltSuppression: number = 200;
  enableLightShowAttract: boolean = true;
  lightShowTime: number = 10;
  reverseButtonOutputPolarity: boolean = true;
  disableUSBSuspend: boolean = true;
  bluetoothEnabled: boolean = false;
  debug: boolean = false;
  buttonRemap: number[] = [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32];
  irOutputPin: number = 255;
  irProtocol: number = 0;
  irCode: number = 0;
  irBits: number = 0;
  irButton: number = 0;
  lowLatencyMode: boolean = false;
  plungerRestingDeadZone: number = 50;

  // Also report the plunger velocity, on the Rz gamepad axis (VPX plunger "Velocity sensor")
  plungerVelocityEnabled: boolean = false;

  // Velocity-based accelerometer input (VP "Accelerometer Velocity Input" feature).
  // When enabled, in addition to the usual raw acceleration on X/Y, the board
  // reports integrated velocity on the Rx/Ry gamepad axes.
  accelerometerVelocityEnabled: boolean = false;
  accelerometerVelocityDecayTime: number = 100; // velocity half-life, in milliseconds
  accelerometerVelocityScale: number = 160;      // INT16 units per mm/s (160 matches VPX's Pinscape preset)

  // Soft limit on the acceleration: linear below the knee, compressed toward
  // the axis max above it so harder hits are needed to go further.
  accelerometerSoftLimitEnabled: boolean = false;
  accelerometerSoftLimitKnee: number = 60;       // knee position, percent of the axis max

  // Legacy RS232/CDC serial DOF fallback for un-updated DirectOutput installs.
  // Default on for backward compatibility; disable once DOF is updated.
  legacySerialDofEnabled: boolean = true;

  // Diagnostic-only hardware status reported by the firmware at boot (not
  // user configurable, never sent back to the board). 0 = not detected;
  // otherwise the I2C address the device responded on.
  expansionBoard1State: number = 0;
  expansionBoard2State: number = 0;
  expansionBoard3State: number = 0;
  mpuState: number = 0;

  // Custom names for inputs and outputs (not sent to board, stored locally)
  inputNames: string[] = Array.from({length: 32}, (_, i) => `Input ${i + 1}`);
  outputNames: string[] = [
    "PWM", "PWM", "PWM", "PWM", "PWM", "PWM", "PWM", "PWM", "PWM", "PWM",
    "PWM", "PWM", "PWM", "PWM", "PWM", "RGB Flippers Red",
    "RGB Flippers Green", "RGB Flippers Blue", "RGB Magna Right Red", "RGB Magna Right Green",
    "RGB Magna Right Blue", "RGB Magna Left Red", "RGB Magna Left Green", "RGB Magna Left Blue",
    "Button 5", "Button 6", "Button 7", "Button 8", "RGB Fire Red", "RGB Fire Green",
    "RGB Fire Blue", "Red Outer Left", "Green Outer Left", "Blue Outer Left", "Red Left", "Green Left", "Blue Left", "Red Center", "Green Center", "Blue Center", "Red Right", "Green Right", "Blue Right", "Red Outer Right", "Green Outer Right", "Blue Outer Right", "Strobe", "PWM", "PWM",
    "PWM", "PWM", "PWM", "PWM", "PWM", "PWM", "PWM", "PWM", "PWM", "PWM", "PWM", "PWM", "PWM", "PWM"
  ];

  // BLE device name (saved to ESP32 NVS, takes effect on reboot)
  deviceName: string = 'PinOne';

  // Advertise over BLE as a stock Xbox Series X controller (gamepad only, no
  // keyboard/DOF; rumble drives the outputs below) instead of the combined
  // keyboard + gamepad + DOF profile. Takes effect after the board restarts.
  bleXboxMode: boolean = false;
  // Outputs (1-based, 0 = none) driven by the Xbox left (strong) and right (weak)
  // rumble motors. PWM mode follows the motor's 0-100% magnitude; on/off mode
  // turns the output fully on once the magnitude reaches bleRumbleThreshold (1-100).
  bleRumbleLeftOutput: number = 1;
  bleRumbleRightOutput: number = 2;
  bleRumblePwm: boolean = false;
  bleRumbleThreshold: number = 1;

  // Enumerate over USB as an XInput (Xbox 360) controller instead of the HID joystick.
  // Uses the Xbox button map, stick axes and rumble outputs above. Takes effect after the
  // board restarts; holding any button at power-up starts it in normal mode instead.
  usbXInputMode: boolean = false;

  // Wi-Fi DOF: the board joins this network and takes output values from ArtNet
  // (e.g. libdof on a Meta Quest). DMX channel artnetFirstChannel drives output 1,
  // the next channel output 2, and so on.
  wifiEnabled: boolean = false;
  wifiSsid: string = '';
  // The board never sends its saved password back; it only reports whether it has
  // one (wifiPasswordSet). null = keep the saved password; a string (even empty)
  // replaces it on the next save. Never written to backups (see toJSON).
  wifiPassword: string | null = null;
  wifiPasswordSet: boolean = false;
  // The SSID the board has saved, which wifiPasswordSet belongs to (not sent to the board)
  wifiSsidSaved: string = '';
  artnetUniverse: number = 0;      // 0-32767
  artnetFirstChannel: number = 1;  // 1-512

  // Gamepad axis each signal is reported on (see axis-conflicts.ts for the labels).
  // USB: 0 = X, 1 = Y, 2 = Z, 3 = Rx, 4 = Ry. The velocity axes only apply while
  // accelerometerVelocityEnabled is on.
  usbNudgeXAxis: number = 0;
  usbNudgeYAxis: number = 1;
  usbPlungerAxis: number = 2;
  usbVelocityXAxis: number = 3;
  usbVelocityYAxis: number = 4;
  // Bluetooth (standard and Xbox profiles): 0 = left X, 1 = left Y, 2 = right X, 3 = right Y
  bleNudgeXAxis: number = 0;
  bleNudgeYAxis: number = 1;
  blePlungerAxis: number = 3;

  // Steam controller mappings (not sent to board, stored locally)
  steamMappings: { [key: string]: any } = {
    A: 6,
    B: 8,
    X: 7,
    Y: 5,
    Up: 27,
    Down: 28,
    Left: 25,
    Right: 26,
    Start: 9,
    Back: 29,
    Guide: null,
    'L-Trigger': 4,
    'R-Trigger': 2,
    'L-Shoulder': 3,
    'R-Shoulder': 1,
    'Left Control Stick': 'Nudge',
    'Right Control Stick': 'Plunger'
  };

  copyValues(board: BoardConfiguration): void {
    this.toySpecialOption = [...board.toySpecialOption];
    this.turnOffState = [...board.turnOffState];
    this.maxOutputState = [...board.maxOutputState];
    this.maxOutputTime = [...board.maxOutputTime];
    this.plungerMax = board.plungerMax;
    this.plungerMin = board.plungerMin;
    this.plungerMid = board.plungerMid;
    this.solenoidButtonMap = [...board.solenoidButtonMap];
    this.solenoidOutputMap = [...board.solenoidOutputMap];
    this.orientation = board.orientation;
    this.orientationRotation = board.orientationRotation;
    this.axisRotationOffset = board.axisRotationOffset;
    this.buttonLockButton = board.buttonLockButton;
    this.buttonLockAllowedButtons = [...board.buttonLockAllowedButtons];
    this.buttonLockActive = board.buttonLockActive;
    this.accelerometer = board.accelerometer;
    this.accelerometerMultiplier = board.accelerometerMultiplier;
    this.accelerometerDeadZone = board.accelerometerDeadZone;
    this.accelerometerTilt = board.accelerometerTilt;
    this.accelerometerMax = board.accelerometerMax;
    this.accelerometerTiltY = board.accelerometerTiltY;
    this.accelerometerMaxY = board.accelerometerMaxY;
    this.plungerAverageRead = board.plungerAverageRead;
    this.nightModeButton = board.nightModeButton;
    this.shiftButton = board.shiftButton;
    this.shiftRemap = [...board.shiftRemap];
    this.shiftKeys = board.shiftKeys.map(keys => [...keys]);
    this.eventButtons = board.eventButtons.map(events => [...events]);
    this.buttonKeys = [...board.buttonKeys];
    this.buttonKeyboardProfile2 = [...board.buttonKeyboardProfile2];
    this.buttonKeyboardProfile3 = [...board.buttonKeyboardProfile3];
    this.buttonKeyboardProfile4 = [...board.buttonKeyboardProfile4];
    this.profileCount = board.profileCount;
    this.profileSwitchButton = board.profileSwitchButton;
    this.profileSwitchHoldTime = board.profileSwitchHoldTime;
    this.profileNotifyOutputs = [...board.profileNotifyOutputs];
    this.profileNotifyPulseCount = [...board.profileNotifyPulseCount];
    this.disableAccelOnPlungerMove = board.disableAccelOnPlungerMove;
    this.enablePlungerQuickRelease = board.enablePlungerQuickRelease;
    this.disablePlungerWhenNotInUse = board.disablePlungerWhenNotInUse;
    this.disableButtonPressWhenKeyboardEnabled = board.disableButtonPressWhenKeyboardEnabled;
    this.buttonKeyDebounce = [...board.buttonKeyDebounce];
    this.buttonDebounceCounter = board.buttonDebounceCounter;
    this.enablePlunger = board.enablePlunger;
    this.tiltSuppression = board.tiltSuppression;
    this.enableLightShowAttract = board.enableLightShowAttract;
    this.lightShowTime = board.lightShowTime;
    this.reverseButtonOutputPolarity = board.reverseButtonOutputPolarity;
    this.disableUSBSuspend = board.disableUSBSuspend;
    this.bluetoothEnabled = board.bluetoothEnabled;
    this.debug = board.debug;
    this.buttonRemap = [...board.buttonRemap];
    this.irOutputPin = board.irOutputPin;
    this.irProtocol = board.irProtocol;
    this.irCode = board.irCode;
    this.irBits = board.irBits;
    this.irButton = board.irButton;
    this.inputNames = [...board.inputNames];
    this.outputNames = [...board.outputNames];
    this.steamMappings = { ...board.steamMappings };
    this.deviceName = board.deviceName;
    this.bleXboxMode = board.bleXboxMode;
    this.bleRumbleLeftOutput = board.bleRumbleLeftOutput;
    this.bleRumbleRightOutput = board.bleRumbleRightOutput;
    this.bleRumblePwm = board.bleRumblePwm;
    this.bleRumbleThreshold = board.bleRumbleThreshold;
    this.usbXInputMode = board.usbXInputMode;
    this.wifiEnabled = board.wifiEnabled;
    this.wifiSsid = board.wifiSsid;
    this.wifiPassword = board.wifiPassword;
    this.wifiPasswordSet = board.wifiPasswordSet;
    this.wifiSsidSaved = board.wifiSsidSaved;
    this.artnetUniverse = board.artnetUniverse;
    this.artnetFirstChannel = board.artnetFirstChannel;
    this.usbNudgeXAxis = board.usbNudgeXAxis;
    this.usbNudgeYAxis = board.usbNudgeYAxis;
    this.usbPlungerAxis = board.usbPlungerAxis;
    this.usbVelocityXAxis = board.usbVelocityXAxis;
    this.usbVelocityYAxis = board.usbVelocityYAxis;
    this.bleNudgeXAxis = board.bleNudgeXAxis;
    this.bleNudgeYAxis = board.bleNudgeYAxis;
    this.blePlungerAxis = board.blePlungerAxis;
    this.lowLatencyMode = board.lowLatencyMode;
    this.plungerRestingDeadZone = board.plungerRestingDeadZone;
    this.plungerVelocityEnabled = board.plungerVelocityEnabled;
    this.accelerometerVelocityEnabled = board.accelerometerVelocityEnabled;
    this.accelerometerVelocityDecayTime = board.accelerometerVelocityDecayTime;
    this.accelerometerVelocityScale = board.accelerometerVelocityScale;
    this.accelerometerSoftLimitEnabled = board.accelerometerSoftLimitEnabled;
    this.accelerometerSoftLimitKnee = board.accelerometerSoftLimitKnee;
    this.legacySerialDofEnabled = board.legacySerialDofEnabled;
    this.expansionBoard1State = board.expansionBoard1State;
    this.expansionBoard2State = board.expansionBoard2State;
    this.expansionBoard3State = board.expansionBoard3State;
    this.mpuState = board.mpuState;
  }

  // Inputs 5-12 become buttons 25-32
  static defaultShiftRemap(): number[] {
    return Array.from({ length: 32 }, (_, i) => (i >= 4 && i < 12 ? i + 21 : 0));
  }

  static defaultEventButtons(): number[] {
    const events = new Array<number>(INPUT_EVENT_COUNT).fill(NO_INPUT);
    events[InputEvent.PLUNGER_LAUNCH] = 23;
    return events;
  }

  // Keyboard keys of a profile by input (0 = default profile). The live array, not a copy.
  profileKeys(profile: number): number[] {
    switch (profile) {
      case 1: return this.buttonKeyboardProfile2;
      case 2: return this.buttonKeyboardProfile3;
      case 3: return this.buttonKeyboardProfile4;
      default: return this.buttonKeys;
    }
  }

  /**
   * Converts the input settings of a backup from before version 3, keeping what every
   * button does. The firmware does the same for its saved settings (Config::migrateInputs):
   *  - a keyboard key used to belong to the gamepad button an input was mapped to; now
   *    it belongs to the input itself
   *  - shift used to turn inputs 5-12 into inputs 25-32, with their mapping and key
   *  - the plunger and tilt buttons were single settings, the same in every profile
   */
  private migrateInputs(old: any): void {
    const input = (value: unknown, fallback: number) => (typeof value === 'number' ? value : fallback);
    const launch = input(old.plungerLaunchButton, 23);
    const push = input(old.buttonOption, 0); // 1 = max, 2 = min, 3 = both
    const tilt = old.tiltButton === 23;
    const events = new Array<number>(INPUT_EVENT_COUNT).fill(NO_INPUT);
    events[InputEvent.PLUNGER_LAUNCH] = launch;
    if (push === 1 || push === 3) events[InputEvent.PLUNGER_MAX] = launch;
    if (push >= 2) events[InputEvent.PLUNGER_MIN] = launch;
    if (tilt) {
      events[InputEvent.TILT_UP] = input(old.tiltButtonUp, 9);
      events[InputEvent.TILT_DOWN] = input(old.tiltButtonDown, 10);
      events[InputEvent.TILT_LEFT] = input(old.tiltButtonLeft, 11);
      events[InputEvent.TILT_RIGHT] = input(old.tiltButtonRight, 12);
    }

    const shifted = (i: number) => i >= 4 && i < 12;
    for (let p = 0; p < PROFILE_COUNT; p++) {
      const keys = this.profileKeys(p);
      const oldKeys = [...keys];
      for (let i = 0; i < 32; i++) keys[i] = oldKeys[this.buttonRemap[i] - 1];
      this.shiftKeys[p] = keys.map((_, i) => (shifted(i) ? keys[i + 20] : 0));
      this.eventButtons[p] = [...events];
    }
    this.shiftRemap = this.buttonRemap.map((_, i) => (shifted(i) ? this.buttonRemap[i + 20] : 0));
  }

  getOrientationString(): string {
    let tempOrientation = this.orientation;
    tempOrientation = tempOrientation % 4;
    switch (tempOrientation) {
      case 0: return "USB Facing Back";
      case 1: return "USB Facing Right";
      case 2: return "USB Facing Front";
      case 3: return "USB Facing Left";
      default: return "";
    }
  }

  setOrientationString(orientation: string, pins: boolean, sideMounted: boolean): void {
    this.orientation = this.getIntegerFromOrientationString(orientation, pins, sideMounted);
  }

  getIntegerFromOrientationString(orientation: string, pins: boolean, sideMounted: boolean): number {
    let returnValue: number = 0;
    switch (orientation) {
      case "USB Facing Back": returnValue = 0; break;
      case "USB Facing Right": returnValue = 1; break;
      case "USB Facing Front": returnValue = 2; break;
      case "USB Facing Left": returnValue = 3; break;
    }
    if (pins) returnValue += 4;
    if (sideMounted) returnValue += 8;
    return returnValue;
  }

  setSensitivityString(sensitivity: string): void {
    this.accelerometerMultiplier = this.getIntegerFromSensitivityString(sensitivity);
  }

  // The stored value is the sensor's range select, which the firmware uses as
  // 0 = +-16g, 1 = +-8g, 2 = +-4g, 3 = +-2g (see MPU6050::setAccelerometerRange).
  getIntegerFromSensitivityString(sensitivity: string): number {
    switch (sensitivity) {
      case "16G (Least Sensitive)": return 0;
      case "8G": return 1;
      case "4G": return 2;
      case "2G (Most Sensitive)": return 3;
      default: return 0;
    }
  }

  getSensitivityString(): string {
    switch (this.accelerometerMultiplier) {
      case 0: return "16G (Least Sensitive)";
      case 1: return "8G";
      case 2: return "4G";
      case 3: return "2G (Most Sensitive)";
      default: return "";
    }
  }
  // Button Mode is only selectable as 1 (keyboard, falls back to gamepad) or 2
  // (keyboard + gamepad) in the config tool now. Legacy boards/configs that still
  // have the old "0 = gamepad only" value, or report an unexpected byte, are
  // normalized to 1.
  static normalizeKeyboardMode(value: number): number {
    return value === 1 || value === 2 ? value : 1;
  }

  /**
   * Builds a configuration from a parsed .pinc backup, migrating files saved by the
   * original PinOne config tool. Anything the old file doesn't contain keeps the
   * defaults from the class field initializers.
   *
   * Files from the original PinOne are recognised by having neither a configVersion
   * nor orientationRotation (both added by this version). Migrated:
   *  - plunger calibration: 10-bit ADC counts (0-1023) -> millivolts (0-3300)
   *  - orientationRotation: derived from the legacy 90 degree orientation bits
   *  - disableButtonPressWhenKeyboardEnabled: boolean -> 1 (keyboard only) / 2 (both)
   *  - unused IR settings (pin 255) reset from 255/0xFFFFFFFF "unset" markers to 0
   *  - arrays resized to their expected lengths
   * Files from before version 3 also have their input settings converted (migrateInputs).
   */
  static fromBackup(parsed: any): BoardConfiguration {
    const config = new BoardConfiguration();
    if (!parsed || typeof parsed !== 'object') {
      return config;
    }
    Object.assign(config, parsed);
    // Settings that no longer exist, read from the file by migrateInputs()
    for (const key of ['buttonOption', 'plungerLaunchButton', 'tiltButton',
      'tiltButtonUp', 'tiltButtonDown', 'tiltButtonLeft', 'tiltButtonRight']) {
      delete (config as any)[key];
    }

    const isLegacy = parsed.configVersion === undefined && parsed.orientationRotation === undefined;
    if (isLegacy) {
      const countsToMv = (counts: number) => Math.round((counts * 3300) / 1023);
      const plungerMax: unknown = parsed.plungerMax;
      const plungerMin: unknown = parsed.plungerMin;
      const plungerMid: unknown = parsed.plungerMid;
      const plungerRestingDeadZone: unknown = parsed.plungerRestingDeadZone;
      if (typeof plungerMax === 'number') config.plungerMax = countsToMv(plungerMax);
      if (typeof plungerMin === 'number') config.plungerMin = countsToMv(plungerMin);
      if (typeof plungerMid === 'number') config.plungerMid = countsToMv(plungerMid);
      if (typeof plungerRestingDeadZone === 'number') {
        config.plungerRestingDeadZone = Math.min(countsToMv(plungerRestingDeadZone), 255);
      }

      // Legacy low two bits were the 90 degree orientation; rotation is in 5 degree steps
      config.orientationRotation = ((Number(parsed.orientation) || 0) & 3) * 18;
      config.axisRotationOffset = 0;

      if (typeof parsed.disableButtonPressWhenKeyboardEnabled === 'boolean') {
        config.disableButtonPressWhenKeyboardEnabled = parsed.disableButtonPressWhenKeyboardEnabled ? 1 : 2;
      }

      if (config.irOutputPin === 255) {
        config.irProtocol = 0;
        config.irCode = 0;
        config.irBits = 0;
      }
    }

    config.disableButtonPressWhenKeyboardEnabled =
      BoardConfiguration.normalizeKeyboardMode(Number(config.disableButtonPressWhenKeyboardEnabled));
    config.configVersion = BoardConfiguration.CONFIG_VERSION;

    // Backups never hold the Wi-Fi password, so restoring one keeps the board's own
    config.wifiPassword = null;
    config.wifiPasswordSet = false;
    config.wifiSsid = typeof parsed.wifiSsid === 'string' ? parsed.wifiSsid : '';
    config.wifiSsidSaved = config.wifiSsid;

    // Resize list fields so a short/long array from an older file can't shift the
    // serialized config or leave undefined entries.
    const fix = (value: any, length: number, fill: number): number[] => {
      const arr = Array.isArray(value) ? value.map(Number) : [];
      while (arr.length < length) arr.push(fill);
      return arr.slice(0, length).map(v => (Number.isFinite(v) ? v : fill));
    };
    config.toySpecialOption = fix(parsed.toySpecialOption, 63, 0);
    if (isLegacy) {
      // The original PinOne had no PWM bit; outputs 1-15 become on/off only by default
      for (let i = 0; i < 15; i++) config.toySpecialOption[i] |= 0x08;
    }
    config.turnOffState = fix(parsed.turnOffState, 63, 0);
    config.maxOutputState = fix(parsed.maxOutputState, 63, 255);
    config.maxOutputTime = fix(parsed.maxOutputTime, 63, 0);
    config.solenoidButtonMap = fix(parsed.solenoidButtonMap, 4, 0);
    config.solenoidOutputMap = fix(parsed.solenoidOutputMap, 4, 0);
    config.buttonKeys = fix(parsed.buttonKeys, 32, 0);
    config.buttonKeyDebounce = fix(parsed.buttonKeyDebounce, 24, 0);
    config.buttonRemap = fix(parsed.buttonRemap, 32, 0).map((v, i) => (v >= 1 && v <= 32 ? v : i + 1));
    config.buttonKeyboardProfile2 = fix(parsed.buttonKeyboardProfile2, 32, 0);
    config.buttonKeyboardProfile3 = fix(parsed.buttonKeyboardProfile3, 32, 0);
    config.buttonKeyboardProfile4 = fix(parsed.buttonKeyboardProfile4, 32, 0);
    config.profileNotifyOutputs = fix(parsed.profileNotifyOutputs, 16, 0);
    config.profileNotifyPulseCount = fix(parsed.profileNotifyPulseCount, 4, 3);
    if (Number(parsed.configVersion) >= 3) {
      config.shiftRemap = fix(parsed.shiftRemap, 32, 0).map(v => (v >= 1 && v <= 32 ? v : 0));
      for (let p = 0; p < PROFILE_COUNT; p++) {
        config.shiftKeys[p] = fix(parsed.shiftKeys?.[p], 32, 0);
        config.eventButtons[p] = fix(parsed.eventButtons?.[p], INPUT_EVENT_COUNT, NO_INPUT);
      }
    } else {
      config.migrateInputs(parsed);
    }

    // Names are local-only; fall back to defaults when the file has none
    const defaults = new BoardConfiguration();
    if (!Array.isArray(parsed.inputNames) || parsed.inputNames.length === 0) {
      config.inputNames = defaults.inputNames;
    }
    if (!Array.isArray(parsed.outputNames) || parsed.outputNames.length === 0) {
      config.outputNames = defaults.outputNames;
    }
    return config;
  }
  getBytesFromNumber(value: number): Uint8Array {
    const buffer = new ArrayBuffer(2);        // Create a buffer of 2 bytes
    const view = new DataView(buffer);        // Create a DataView for easier byte manipulation
    view.setInt16(0, value, true);            // Set the 16-bit integer in little-endian format
    return new Uint8Array(buffer);            // Return a Uint8Array view of the buffer
  }
  toConfigBytes(): Uint8Array {
    const configArray = new Uint8Array(905);
    configArray.set(this.toySpecialOption, 0);
    configArray.set(this.turnOffState, 63);
    configArray.set(this.maxOutputState, 126);
    configArray.set(this.maxOutputTime, 189);
    const plungerMaxArray = this.getBytesFromNumber(this.plungerMax);
    configArray[252] = plungerMaxArray[1];
    configArray[253] = plungerMaxArray[0];
    const plungerMinArray = this.getBytesFromNumber(this.plungerMin);
    configArray[254] = plungerMinArray[1];
    configArray[255] = plungerMinArray[0];
    const plungerMidArray = this.getBytesFromNumber(this.plungerMid);
    configArray[256] = plungerMidArray[1];
    configArray[257] = plungerMidArray[0];
    configArray.set(this.solenoidButtonMap, 258);
    configArray.set(this.solenoidOutputMap, 262);
    configArray[266] = this.orientation;
    configArray[267] = Number(this.accelerometer);
    configArray[268] = this.accelerometerMultiplier;

    if (this.accelerometerMax < 10) {
      this.accelerometerMax = 10;
    }
    if (this.accelerometerMaxY < 10) {
      this.accelerometerMaxY = 10;
    }
    if (this.accelerometerTilt > this.accelerometerMax) {
      this.accelerometerTilt = this.accelerometerMax - 1
    }
    if (this.accelerometerTiltY > this.accelerometerMaxY) {
      this.accelerometerTiltY = this.accelerometerMaxY - 1
    }
    if (this.accelerometerDeadZone > this.accelerometerTilt || this.accelerometerDeadZone > this.accelerometerTiltY) {
      this.accelerometerDeadZone = this.accelerometerTilt > this.accelerometerTiltY ? this.accelerometerTilt -1 : this.accelerometerTiltY -1;
    }

    const accelerometerDeadZoneArray = this.getBytesFromNumber(this.accelerometerDeadZone);
    configArray[269] = accelerometerDeadZoneArray[1];
    configArray[270] = accelerometerDeadZoneArray[0];
    // 271 is reserved (was the plunger min/max option)
    const accelerometerTiltArray = this.getBytesFromNumber(this.accelerometerTilt);
    configArray[272] = accelerometerTiltArray[1];
    configArray[273] = accelerometerTiltArray[0];
    const accelerometerMaxArray = this.getBytesFromNumber(this.accelerometerMax);
    configArray[274] = accelerometerMaxArray[1];
    configArray[275] = accelerometerMaxArray[0];
    configArray[276] = this.plungerAverageRead;
    configArray[277] = this.nightModeButton;
    // 278 and 279 are reserved (were the plunger launch button and tilt enable)
    configArray[280] = this.shiftButton;
    configArray.set(this.buttonKeys, 281);
    configArray[313] = Number(this.disableAccelOnPlungerMove);
    configArray[314] = Number(this.enablePlungerQuickRelease < 20 ? 0 : this.enablePlungerQuickRelease);
    configArray[315] = Number(this.disablePlungerWhenNotInUse);
    configArray[316] = Number(this.disableButtonPressWhenKeyboardEnabled);
    const accelerometerTiltYArray = this.getBytesFromNumber(this.accelerometerTiltY);
    configArray[317] = accelerometerTiltYArray[1];
    configArray[318] = accelerometerTiltYArray[0];
    const accelerometerMaxYArray = this.getBytesFromNumber(this.accelerometerMaxY);
    configArray[319] = accelerometerMaxYArray[1];
    configArray[320] = accelerometerMaxYArray[0];
    configArray.set(this.buttonKeyDebounce, 321);
    configArray[345] = this.buttonDebounceCounter;
    configArray[346] = Number(this.enablePlunger);
    configArray[347] = this.tiltSuppression;
    configArray[348] = Number(this.enableLightShowAttract);
    configArray[349] = this.lightShowTime == 0 ? 1 : this.lightShowTime;
    configArray[350] = Number(this.reverseButtonOutputPolarity);
    configArray[351] = Number(this.disableUSBSuspend);
    configArray[352] = Number(this.bluetoothEnabled);
    configArray[353] = Number(this.debug);
    configArray.set(this.buttonRemap, 354);
    // 386-389 are reserved (were the tilt buttons)
    configArray[390] = Number(this.irOutputPin);
    configArray[391] = Number(this.irProtocol);
    // irCode is 32-bit, send as 4 bytes (big-endian to match Arduino format)
    // Use >>> for unsigned right shift to handle large values correctly
    configArray[392] = (this.irCode >>> 24) & 0xFF;
    configArray[393] = (this.irCode >>> 16) & 0xFF;
    configArray[394] = (this.irCode >>> 8) & 0xFF;
    configArray[395] = this.irCode & 0xFF;
    configArray[396] = Number(this.irBits);
    configArray[397] = Number(this.irButton);
    configArray[398] = Number(this.lowLatencyMode);
    configArray[399] = this.plungerRestingDeadZone;
    configArray[400] = Number(this.accelerometerVelocityEnabled);
    const velocityDecayArray = this.getBytesFromNumber(this.accelerometerVelocityDecayTime);
    configArray[401] = velocityDecayArray[1];
    configArray[402] = velocityDecayArray[0];
    const velocityScaleArray = this.getBytesFromNumber(this.accelerometerVelocityScale);
    configArray[403] = velocityScaleArray[1];
    configArray[404] = velocityScaleArray[0];
    configArray[405] = Number(this.legacySerialDofEnabled);

    configArray.set(this.buttonKeyboardProfile2, 406);
    configArray.set(this.buttonKeyboardProfile3, 438);
    configArray.set(this.buttonKeyboardProfile4, 470);
    configArray[502] = this.profileCount;
    configArray[503] = this.profileSwitchButton;
    const profileHoldArray = this.getBytesFromNumber(this.profileSwitchHoldTime);
    configArray[504] = profileHoldArray[1];
    configArray[505] = profileHoldArray[0];
    configArray.set(this.profileNotifyOutputs, 506);
    configArray.set(this.profileNotifyPulseCount, 522);

    configArray[526] = ((this.orientationRotation % 72) + 72) % 72;
    configArray[527] = ((this.axisRotationOffset % 72) + 72) % 72;

    configArray[528] = this.buttonLockButton;
    // Allowed-button bitmask (bit n = button n+1), big-endian to match irCode
    let lockMask = 0;
    for (const b of this.buttonLockAllowedButtons) {
      if (b >= 0 && b < 32) lockMask |= (1 << b);
    }
    lockMask = lockMask >>> 0;
    configArray[529] = (lockMask >>> 24) & 0xFF;
    configArray[530] = (lockMask >>> 16) & 0xFF;
    configArray[531] = (lockMask >>> 8) & 0xFF;
    configArray[532] = lockMask & 0xFF;

    // Bluetooth button map (derived from the Steam mappings) and device name
    configArray.set(BoardConfiguration.computeBleButtonMap(this.steamMappings), 533);
    const nameBytes = new TextEncoder().encode(this.deviceName.substring(0, 31));
    configArray.set(nameBytes.slice(0, 31), 565);

    configArray[597] = Number(this.accelerometerSoftLimitEnabled);
    configArray[598] = this.accelerometerSoftLimitKnee;

    configArray[599] = Number(this.bleXboxMode);

    configArray[600] = this.usbNudgeXAxis;
    configArray[601] = this.usbNudgeYAxis;
    configArray[602] = this.usbPlungerAxis;
    configArray[603] = this.usbVelocityXAxis;
    configArray[604] = this.usbVelocityYAxis;
    configArray[605] = this.bleNudgeXAxis;
    configArray[606] = this.bleNudgeYAxis;
    configArray[607] = this.blePlungerAxis;

    configArray[608] = this.bleRumbleLeftOutput;
    configArray[609] = this.bleRumbleRightOutput;
    configArray[610] = Number(this.bleRumblePwm);
    configArray[611] = Math.min(Math.max(Math.round(this.bleRumbleThreshold) || 1, 1), 100);

    configArray[612] = Number(this.wifiEnabled);
    configArray.set(BoardConfiguration.utf8Bytes(this.wifiSsid, 32), 613);
    // 1 = replace the saved password with the next 64 bytes, 0 = keep it
    configArray[645] = this.wifiPassword !== null ? 1 : 0;
    if (this.wifiPassword !== null) {
      configArray.set(BoardConfiguration.utf8Bytes(this.wifiPassword, 64), 646);
    }
    const universe = BoardConfiguration.clampInt(this.artnetUniverse, 0, 32767, 0);
    configArray[710] = (universe >> 8) & 0xFF;
    configArray[711] = universe & 0xFF;
    const firstChannel = BoardConfiguration.clampInt(this.artnetFirstChannel, 1, 512, 1);
    configArray[712] = (firstChannel >> 8) & 0xFF;
    configArray[713] = firstChannel & 0xFF;

    configArray[714] = Number(this.usbXInputMode);

    configArray[715] = Number(this.plungerVelocityEnabled);

    configArray.set(this.shiftRemap, 716);
    for (let p = 0; p < PROFILE_COUNT; p++) {
      configArray.set(this.shiftKeys[p], 748 + p * 32);
      configArray.set(this.eventButtons[p], 876 + p * INPUT_EVENT_COUNT);
    }

    configArray[904] = 42;
    return configArray;
  }

  // UTF-8 bytes of a string, cut to at most maxBytes without splitting a character
  static utf8Bytes(value: string, maxBytes: number): Uint8Array {
    const encoder = new TextEncoder();
    let bytes = encoder.encode(value);
    let chars = Array.from(value);
    while (bytes.length > maxBytes) {
      chars = chars.slice(0, -1);
      bytes = encoder.encode(chars.join(''));
    }
    return bytes;
  }

  static clampInt(value: number, min: number, max: number, fallback: number): number {
    const n = Math.round(Number(value));
    return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fallback;
  }

  // Used by JSON.stringify for backups: the Wi-Fi password never goes into a file
  toJSON(): any {
    const copy: any = { ...this };
    delete copy.wifiPassword;
    delete copy.wifiPasswordSet;
    delete copy.wifiSsidSaved;
    return copy;
  }

  // Called once the board has saved this config: it now holds this network and password
  markWifiSaved(): void {
    this.wifiSsidSaved = this.wifiSsid;
    if (this.wifiPassword !== null) {
      this.wifiPasswordSet = this.wifiPassword !== '';
      this.wifiPassword = null;
    }
  }

  static stringToConfig(str: string): BoardConfiguration {
    const config = new BoardConfiguration();
    const configString = str.split(",").map(Number);
    config.toySpecialOption = configString.slice(0, 63);
    config.turnOffState = configString.slice(63, 126);
    config.maxOutputState = configString.slice(126, 189);
    config.maxOutputTime = configString.slice(189, 252);
    config.plungerMax = configString[252];
    config.plungerMin = configString[253];
    config.plungerMid = configString[254];
    config.solenoidButtonMap = configString.slice(255, 259);
    config.solenoidOutputMap = configString.slice(259, 263);
    config.orientation = configString[263];
    config.accelerometer = Boolean(configString[264]);
    config.accelerometerMultiplier = configString[265];
    config.accelerometerDeadZone = configString[266];
    // 267 is reserved, as are 272, 273 and 378-381 (see toConfigBytes)
    config.accelerometerTilt = configString[268];
    config.accelerometerMax = configString[269];
    config.plungerAverageRead = configString[270];
    config.nightModeButton = configString[271];
    config.shiftButton = configString[274];
    config.buttonKeys = configString.slice(275, 307);
    config.disableAccelOnPlungerMove = Boolean(configString[307]);
    config.enablePlungerQuickRelease = configString[308];
    config.disablePlungerWhenNotInUse = Boolean(configString[309]);
    config.disableButtonPressWhenKeyboardEnabled = BoardConfiguration.normalizeKeyboardMode(configString[310]);
    config.accelerometerTiltY = configString[311];
    config.accelerometerMaxY = configString[312];
    config.buttonKeyDebounce = configString.slice(313, 337);
    config.buttonDebounceCounter = configString[337];
    config.enablePlunger = Boolean(configString[338]);
    config.tiltSuppression = configString[339];
    config.enableLightShowAttract = Boolean(configString[340]);
    config.lightShowTime = configString[341];
    config.reverseButtonOutputPolarity = Boolean(configString[342]);
    config.disableUSBSuspend = Boolean(configString[343]);
    config.bluetoothEnabled = Boolean(configString[344]);
    config.debug = Boolean(configString[345]);
    config.buttonRemap = configString.slice(346, 378).map((value, index) => value >= 1 && value <= 32 ? value : index + 1);
    config.irOutputPin = configString[382];
    config.irProtocol = configString[383];
    // irCode is sent as 4 bytes (big-endian), reconstruct the 32-bit value
    // Use >>> 0 to convert to unsigned 32-bit integer (JavaScript bitwise ops return signed)
    config.irCode = ((configString[384] << 24) | (configString[385] << 16) | (configString[386] << 8) | configString[387]) >>> 0;
    config.irBits = configString[388];
    config.irButton = configString[389];
    config.lowLatencyMode = Boolean(configString[390]);
    config.plungerRestingDeadZone = configString[391];
    config.accelerometerVelocityEnabled = Boolean(configString[392]);
    config.accelerometerVelocityDecayTime = configString[393];
    config.accelerometerVelocityScale = configString[394];
    config.legacySerialDofEnabled = Boolean(configString[395]);

    config.buttonKeyboardProfile2 = configString.slice(396, 428);
    config.buttonKeyboardProfile3 = configString.slice(428, 460);
    config.buttonKeyboardProfile4 = configString.slice(460, 492);
    config.profileCount = configString[492];
    config.profileSwitchButton = configString[493];
    config.profileSwitchHoldTime = configString[494];
    config.profileNotifyOutputs = configString.slice(495, 511);
    config.profileNotifyPulseCount = configString.slice(511, 515);

    config.orientationRotation = configString[515];
    config.axisRotationOffset = configString[516];

    config.buttonLockButton = configString[517];
    const lockMask = ((configString[518] << 24) | (configString[519] << 16) | (configString[520] << 8) | configString[521]) >>> 0;
    config.buttonLockAllowedButtons = [];
    for (let i = 0; i < 32; i++) {
      if ((lockMask >>> i) & 1) config.buttonLockAllowedButtons.push(i);
    }

    // Bluetooth button map and device name live on the board with the rest of the config
    const bleMap = configString.slice(522, 554);
    config.steamMappings = BoardConfiguration.steamMappingsFromBleMap(bleMap, config.steamMappings);
    const nameBytes = configString.slice(554, 586);
    const nameEnd = nameBytes.indexOf(0);
    const nameChars = nameEnd >= 0 ? nameBytes.slice(0, nameEnd) : nameBytes;
    config.deviceName = new TextDecoder().decode(new Uint8Array(nameChars)) || 'PinOne';

    config.expansionBoard1State = configString[586];
    config.expansionBoard2State = configString[587];
    config.expansionBoard3State = configString[588];
    config.mpuState = configString[589];

    config.accelerometerSoftLimitEnabled = Boolean(configString[590]);
    config.accelerometerSoftLimitKnee = configString[591];

    config.bleXboxMode = Boolean(configString[592]);

    config.usbNudgeXAxis = configString[593];
    config.usbNudgeYAxis = configString[594];
    config.usbPlungerAxis = configString[595];
    config.usbVelocityXAxis = configString[596];
    config.usbVelocityYAxis = configString[597];
    config.bleNudgeXAxis = configString[598];
    config.bleNudgeYAxis = configString[599];
    config.blePlungerAxis = configString[600];

    config.bleRumbleLeftOutput = configString[601];
    config.bleRumbleRightOutput = configString[602];
    config.bleRumblePwm = Boolean(configString[603]);
    config.bleRumbleThreshold = configString[604];

    config.wifiEnabled = Boolean(configString[605]);
    const ssidBytes = configString.slice(606, 638);
    const ssidEnd = ssidBytes.indexOf(0);
    config.wifiSsid = new TextDecoder().decode(new Uint8Array(ssidEnd >= 0 ? ssidBytes.slice(0, ssidEnd) : ssidBytes));
    config.wifiPasswordSet = Boolean(configString[638]);
    config.wifiPassword = null;
    config.wifiSsidSaved = config.wifiSsid;
    config.artnetUniverse = configString[639];
    config.artnetFirstChannel = configString[640];

    config.usbXInputMode = Boolean(configString[641]);

    config.plungerVelocityEnabled = Boolean(configString[642]);

    config.shiftRemap = configString.slice(643, 675);
    for (let p = 0; p < PROFILE_COUNT; p++) {
      config.shiftKeys[p] = configString.slice(675 + p * 32, 707 + p * 32);
      config.eventButtons[p] = configString.slice(803 + p * INPUT_EVENT_COUNT, 803 + (p + 1) * INPUT_EVENT_COUNT);
    }

    if (str.split(",")[831] !== "E") {
      throw new Error("Error in config string returned!");
    }

    return config;
  }

  /**
   * Converts steamMappings (Xbox control name → PinOne button number 1-32) into
   * a 32-byte BLE slot map (indexed by PinOne button index 0-31).
   *
   * Slot values:
   *   0  = unmapped
   *   1  = A  (GP_BTN_A)
   *   2  = B  (GP_BTN_B)
   *   3  = X  (GP_BTN_X)
   *   4  = Y  (GP_BTN_Y)
   *   5  = LB / L-Shoulder (GP_BTN_LB)
   *   6  = RB / R-Shoulder (GP_BTN_RB)
   *   7  = Back / Select   (GP_BTN_SELECT)
   *   8  = Start           (GP_BTN_START)
   *   9  = D-pad Up
   *   10 = D-pad Down
   *   11 = D-pad Left
   *   12 = D-pad Right
   *   13 = Left Trigger  (digital, lt = 1023 when pressed)
   *   14 = Right Trigger (digital, rt = 1023 when pressed)
   *   15 = Guide (USB XInput mode only; the Bluetooth profiles ignore it)
   *
   * The same map drives USB XInput mode.
   */
  // Xbox control name -> BLE slot, see computeBleButtonMap for the slot meanings.
  static readonly BLE_CONTROL_SLOTS: { [key: string]: number } = {
    'A':          1,
    'B':          2,
    'X':          3,
    'Y':          4,
    'L-Shoulder': 5,
    'R-Shoulder': 6,
    'Back':       7,
    'Start':      8,
    'Up':         9,
    'Down':       10,
    'Left':       11,
    'Right':      12,
    'L-Trigger':  13,
    'R-Trigger':  14,
    'Guide':      15,
  };

  /**
   * Inverse of computeBleButtonMap: rebuilds the control -> button number mappings
   * from the 32-slot map stored on the board. Controls with no button become null.
   * Entries not in the BLE map (sticks, Guide) are taken from `base`.
   */
  static steamMappingsFromBleMap(map: number[], base: { [key: string]: any }): { [key: string]: any } {
    const result: { [key: string]: any } = { ...base };
    for (const control of Object.keys(BoardConfiguration.BLE_CONTROL_SLOTS)) {
      result[control] = null;
    }
    map.forEach((slot, index) => {
      for (const [control, controlSlot] of Object.entries(BoardConfiguration.BLE_CONTROL_SLOTS)) {
        if (controlSlot === slot && result[control] === null) {
          result[control] = index + 1;
        }
      }
    });
    return result;
  }

  static computeBleButtonMap(steamMappings: { [key: string]: any }): number[] {
    const controlToSlot = BoardConfiguration.BLE_CONTROL_SLOTS;

    const map: number[] = new Array<number>(32).fill(0);
    for (const [control, slot] of Object.entries(controlToSlot)) {
      const buttonNum = steamMappings[control];
      if (typeof buttonNum === 'number' && buttonNum >= 1 && buttonNum <= 32) {
        map[buttonNum - 1] = slot;
      }
    }
    return map;
  }

}