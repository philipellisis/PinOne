import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { GenericDialogComponent } from '../generic-dialog/generic-dialog.component';
import { ConnectionService, MessageType } from '../shared/connection.service';
import { BoardConfiguration } from '../shared/board-configuration';
import { Subscription } from 'rxjs';
import { ADMIN } from '../shared/models';
import { BLE_AXIS_OPTIONS, getBleAxisConflicts } from '../shared/axis-conflicts';
declare const window: any;
@Component({
  selector: 'app-steam-config',
  templateUrl: './steam-config.component.html',
  styleUrls: ['./steam-config.component.scss'],
})
export class SteamConfigComponent implements OnInit, OnDestroy {
  fileName: string | null = 'C:\\Program Files (x86)\\Steam\\config\\config.vdf';

  // BLE device name (part of the board config, takes effect after the ESP32 restarts)
  deviceName: string = 'PinOne';

  // Advertise as an Xbox controller over BLE (takes effect after the board restarts)
  bleXboxMode: boolean = false;

  // Enumerate over USB as an XInput controller (takes effect after the board restarts)
  usbXInputMode: boolean = false;

  // Outputs the Xbox rumble motors drive (1-based, 0 = none), and whether they follow
  // the motor's level (PWM) or switch fully on at a threshold (part of the board config)
  bleRumbleLeftOutput: number = 1;
  bleRumbleRightOutput: number = 2;
  bleRumblePwm: boolean = false;
  bleRumbleThreshold: number = 1;
  outputNames: string[] = [];

  // Which Bluetooth stick axis the nudge and plunger are reported on (both profiles)
  axisOptions = BLE_AXIS_OPTIONS;
  bleNudgeXAxis: number = 0;
  bleNudgeYAxis: number = 1;
  blePlungerAxis: number = 3;
  axisConflicts: string[] = [];

  // Subscriptions
  private comPortDataSubscription: Subscription | null = null;
  private configSubscription: Subscription | null = null;

  // Current config
  private currentConfig: BoardConfiguration | null = null;

  // Button press state tracking
  buttonPressStates: boolean[] = new Array(32).fill(false);
  pressedHighlightId: string | null = null;
  pressedControlNames: string[] = [];
  isHighlightFromPress: boolean = false; // Track if highlight is from button press vs hover

  constructor(
    private dialog: MatDialog,
    private connectionService: ConnectionService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.buildSteamSettings();

    // Subscribe to config changes to load saved steam mappings
    this.configSubscription = this.connectionService.config$.subscribe(config => {
      this.currentConfig = config;
      if (config && config.steamMappings && Object.keys(config.steamMappings).length > 0) {
        console.log('Loading saved steam mappings from config');
        this.selectedValues = { ...config.steamMappings };
        this.buildSteamSettings();
      }
      if (config && config.deviceName) {
        this.deviceName = config.deviceName;
      }
      if (config) {
        this.bleXboxMode = config.bleXboxMode;
        this.usbXInputMode = config.usbXInputMode;
        this.bleRumbleLeftOutput = config.bleRumbleLeftOutput;
        this.bleRumbleRightOutput = config.bleRumbleRightOutput;
        this.bleRumblePwm = config.bleRumblePwm;
        this.bleRumbleThreshold = config.bleRumbleThreshold;
        this.outputNames = config.outputNames;
        this.bleNudgeXAxis = config.bleNudgeXAxis;
        this.bleNudgeYAxis = config.bleNudgeYAxis;
        this.blePlungerAxis = config.blePlungerAxis;
        this.axisConflicts = getBleAxisConflicts(config);
        // The USB entry follows the USB axis assignments from the Inputs page
        this.buildSteamSettings();
      }
    });

    // Enable admin mode to receive button press data
    window.electronAPI.enableAdmin(ADMIN.BUTTONS);

    // Subscribe to button press data
    this.comPortDataSubscription = this.connectionService.comPortData$.subscribe(data => {
      if (data && data.type === MessageType.BUTTONS && data.buttons) {
        // Update button press states
        for (let i = 0; i < data.buttons.length && i < 32; i++) {
          this.buttonPressStates[i] = Boolean(data.buttons[i]);
        }

        // Update pressed control names and highlight
        this.updatePressedControls();
        this.cdr.detectChanges();
      }

      // Re-enable admin mode after config is received
      if (data && data.type === MessageType.RESPONSE && data.message === 'S') {
        window.electronAPI.enableAdmin(ADMIN.BUTTONS);
      }
    });
  }

  ngOnDestroy(): void {
    // Disable admin mode
    window.electronAPI.enableAdmin(ADMIN.OFF);

    // Unsubscribe from observables
    if (this.comPortDataSubscription) {
      this.comPortDataSubscription.unsubscribe();
      this.comPortDataSubscription = null;
    }
    if (this.configSubscription) {
      this.configSubscription.unsubscribe();
      this.configSubscription = null;
    }
  }
  // Mapping of control names to their IDs in the controller image
  controlHighlightIds: { [key: string]: string } = {
    A: 'cbA',
    B: 'cbB',
    X: 'cbX',
    Y: 'cbY',
    Up: 'cbUp',
    Down: 'cbDown',
    Left: 'cbLeft',
    Right: 'cbRight',
    Start: 'cbStart',
    Back: 'cbBack',
    Guide: 'cbXBox',
    'L-Trigger': 'cbLSh',
    'R-Trigger': 'cbRSh',
    'L-Shoulder': 'cbLSh',
    'R-Shoulder': 'cbRSh',
    'Left Control Stick': 'cbLeftControl',
    'Right Control Stick': 'cbRightControl',
  };

  // Options for dropdowns
  buttonOptions = Array.from({ length: 32 }, (_, i) => i + 1); // Numbers 1-32
  controlOptions = ['Plunger', 'Nudge']; // Options for control sticks

  // Selected values for each control
  selectedValues: { [key: string]: any } = {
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
    'Right Control Stick': 'Plunger',
  };

    // Arrays of control names
    normalButtons = [
      'A',
      'B',
      'X',
      'Y',
      'Up',
      'Down',
      'Left',
      'Right',
      'Start',
      'Back',
      'Guide',
      'L-Trigger',
      'R-Trigger',
      'L-Shoulder',
      'R-Shoulder',
    ];
    controlSticks = ['Left Control Stick', 'Right Control Stick'];

    
  // Current highlight ID for the controller image component
  currentHighlightId: string | null = null;

  // Variable to store the generated settings
  steamSettings: string = '';

  // Fixed BLE mapping — GUID prefix 05000000 = BLE HID on Windows.
  // Button and axis positions come from BleHidController.h bitmasks and the
  // HID descriptor order; they never change regardless of the user's button map.
  bleSteamSettings: string = '';

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const file = input.files[0];
      this.fileName = file.name;
    }
  }

  openErrorDialog(errorMessage: string): void {
    this.dialog.open(GenericDialogComponent, {
      data: {
        title: 'File Save Error',
        message: errorMessage,
      },
    });
  }
  openMessageDialog(errorMessage: string, title: string = 'VDF File Saved'): void {
    this.dialog.open(GenericDialogComponent, {
      data: {
        title,
        message: errorMessage,
      },
    });
  }
  // Method to build the steamSettings variable
  buildSteamSettings() {
    const str: string[] = [];

    // The GUID and crc hold SDL's CRC-16 of the board's USB manufacturer and HID
    // interface names, "PinOne PinOne Ultra" (see nameHidInterfaces() in the firmware's
    // UsbHid.cpp), and the GUID its USB vendor and product IDs (39F5 and 920A, low byte
    // first). sendVDFFile() adds entries for older firmware.
    str.push('0300d335f53900000a92000000000000,PinOne Ultra,crc:35d3,platform:Windows,');

    const controls = this.selectedValues;

    if (controls['A'] !== null) {
      str.push(`a:b${controls['A'] - 1},`);
    }
    if (controls['B'] !== null) {
      str.push(`b:b${controls['B'] - 1},`);
    }
    if (controls['X'] !== null) {
      str.push(`x:b${controls['X'] - 1},`);
    }
    if (controls['Y'] !== null) {
      str.push(`y:b${controls['Y'] - 1},`);
    }
    if (controls['Left'] !== null) {
      str.push(`dpleft:b${controls['Left'] - 1},`);
    }
    if (controls['Right'] !== null) {
      str.push(`dpright:b${controls['Right'] - 1},`);
    }
    if (controls['Up'] !== null) {
      str.push(`dpup:b${controls['Up'] - 1},`);
    }
    if (controls['Down'] !== null) {
      str.push(`dpdown:b${controls['Down'] - 1},`);
    }
    // SDL numbers the USB axes by HID usage: X=a0, Y=a1, Z=a2, Rx=a3, Ry=a4, which
    // is the same numbering as the firmware's USB axis assignments. The plunger
    // stick's X reads the left/right velocity axis.
    const usb = this.currentConfig;
    const nudgeX = usb ? usb.usbNudgeXAxis : 0;
    const nudgeY = usb ? usb.usbNudgeYAxis : 1;
    const plungerAxis = usb ? usb.usbPlungerAxis : 2;
    const velocityX = usb ? usb.usbVelocityXAxis : 3;
    const stickAxes = (control: string, prefix: string): string => {
      if (control === 'Plunger') {
        return `${prefix}x:a${velocityX},${prefix}y:a${plungerAxis},`;
      } else if (control === 'Nudge') {
        return `${prefix}x:a${nudgeX},${prefix}y:a${nudgeY},`;
      }
      return '';
    };
    if (controls['Left Control Stick'] !== null) {
      str.push(stickAxes(String(controls['Left Control Stick']), 'left'));
    }
    if (controls['Right Control Stick'] !== null) {
      str.push(stickAxes(String(controls['Right Control Stick']), 'right'));
    }
    if (controls['L-Shoulder'] !== null) {
      str.push(`leftshoulder:b${controls['L-Shoulder'] - 1},`);
    }
    if (controls['L-Trigger'] !== null) {
      str.push(`lefttrigger:b${controls['L-Trigger'] - 1},`);
    }
    if (controls['R-Shoulder'] !== null) {
      str.push(`rightshoulder:b${controls['R-Shoulder'] - 1},`);
    }
    if (controls['R-Trigger'] !== null) {
      str.push(`righttrigger:b${controls['R-Trigger'] - 1},`);
    }
    if (controls['Back'] !== null) {
      str.push(`back:b${controls['Back'] - 1},`);
    }
    if (controls['Start'] !== null) {
      str.push(`start:b${controls['Start'] - 1},`);
    }
    if (controls['Guide'] !== null) {
      str.push(`guide:b${controls['Guide']},`); // Assuming guide button index is not decremented
    }

    str.push('steam:2,');

    this.steamSettings = str.join('');
    this.bleSteamSettings = this.buildBleSteamSettings();
  }

  // Generates the fixed SDL mapping for the BLE (Bluetooth Low Energy) version of
  // the controller.  Button positions come from the bitmasks in BleHidController.h;
  // SDL numbers the axes by HID usage (X=a0, Y=a1, Z=a2, Rx=a3, Ry=a4, Rz=a5).
  // D-pad is a hat switch (h0.x), and triggers are axes — not buttons.
  buildBleSteamSettings(): string {
    const str: string[] = [];

    // BLE uses VID 0x39F5 / PID 0x9208 (USB has its own PID since firmware 4.0.0).
    // SDL GUID: prefix 05000000 (BLE HID on Windows), VID f539, PID 0892
    // (little-endian).  Distinct from USB by the bus-type byte (03 there) and PID, so
    // Steam stores separate controller profiles for each connection type.
    str.push('05000000f53900000892000000000000,PinOne BLE,platform:Windows,');

    // ---- Buttons (fixed by GP_BTN_* bitmasks in BleHidController.h) ----
    str.push('a:b0,');            // GP_BTN_A      = 0x0001  → bit 0
    str.push('b:b1,');            // GP_BTN_B      = 0x0002  → bit 1
    str.push('x:b3,');            // GP_BTN_X      = 0x0008  → bit 3
    str.push('y:b4,');            // GP_BTN_Y      = 0x0010  → bit 4
    str.push('leftshoulder:b6,'); // GP_BTN_LB     = 0x0040  → bit 6
    str.push('rightshoulder:b7,');// GP_BTN_RB     = 0x0080  → bit 7
    str.push('back:b10,');        // GP_BTN_SELECT = 0x0400  → bit 10
    str.push('start:b11,');       // GP_BTN_START  = 0x0800  → bit 11

    // ---- D-pad (hat switch in HID descriptor — not individual buttons) ----
    str.push('dpup:h0.1,dpright:h0.2,dpdown:h0.4,dpleft:h0.8,');

    // SDL assigns axis indices by HID usage value, NOT by position in the descriptor:
    //   0x30 X  → a0 (left X)    0x31 Y  → a1 (left Y)
    //   0x32 Z  → a2 (right X)   0x33 Rx → a3 (LT)
    //   0x34 Ry → a4 (RT)        0x35 Rz → a5 (right Y)
    str.push('lefttrigger:a3,righttrigger:a4,');

    // ---- Analog sticks ----
    // All four stick axes are always mapped: which one carries the nudge or the
    // plunger is chosen on the board (Bluetooth axis assignments below).
    str.push('leftx:a0,lefty:a1,rightx:a2,righty:a5,');

    str.push('steam:2,');
    return str.join('');
  }

  copiedUsb = false;
  copiedBle = false;

  copyUsbSettings(): void {
    void navigator.clipboard.writeText(this.steamSettings);
    this.copiedUsb = true;
    setTimeout(() => { this.copiedUsb = false; this.cdr.detectChanges(); }, 2000);
  }

  copyBleSettings(): void {
    void navigator.clipboard.writeText(this.bleSteamSettings);
    this.copiedBle = true;
    setTimeout(() => { this.copiedBle = false; this.cdr.detectChanges(); }, 2000);
  }
  async sendCalibration() {
    if (this.connectionService.simulated) {
      this.openMessageDialog('Steam\'s config file is not changed in simulation mode.', 'Simulation Mode');
      return;
    }
    console.log('Sending calibration:', this.steamSettings);

    // Save the Steam VDF file (USB entry + BT-classic entry + BLE entry)
    const settingsSaved = await window.electronAPI.sendVDFFile(this.steamSettings, 'C:\\Program Files (x86)\\Steam\\config\\config.vdf', this.bleSteamSettings);
    if (!settingsSaved) {
      console.error('Error saving VDF settings');
      this.openErrorDialog('Error saving Steam config file');
      return;
    }
    console.log('VDF settings saved');
    this.openMessageDialog('Steam config saved.');
  }

  // The Bluetooth button map and device name are part of the board config, so they
  // are saved to the board with "Save Config" like every other setting.
  onDeviceNameChange() {
    if (this.currentConfig) {
      this.currentConfig.deviceName = this.deviceName;
      this.connectionService.setConfig(this.currentConfig);
    }
  }

  // Makes the board forget every paired Bluetooth host. Hosts must be re-paired, and
  // should have the board removed from their own Bluetooth list first.
  async clearBluetoothPairings() {
    await window.electronAPI.enableAdmin(ADMIN.CLEAR_BLE_BONDS);
    this.openMessageDialog(
      'The board has forgotten all paired Bluetooth devices. Remove it from the Bluetooth list on each device, then pair again.',
      'Bluetooth Pairings Cleared'
    );
  }

  onBleXboxModeChange() {
    if (this.currentConfig) {
      this.currentConfig.bleXboxMode = this.bleXboxMode;
      this.connectionService.setConfig(this.currentConfig);
    }
  }

  onUsbXInputModeChange() {
    if (this.currentConfig) {
      this.currentConfig.usbXInputMode = this.usbXInputMode;
      this.connectionService.setConfig(this.currentConfig);
    }
  }

  onRumbleChange() {
    this.bleRumbleThreshold = Math.min(Math.max(Math.round(this.bleRumbleThreshold) || 1, 1), 100);
    if (this.currentConfig) {
      this.currentConfig.bleRumbleLeftOutput = this.bleRumbleLeftOutput;
      this.currentConfig.bleRumbleRightOutput = this.bleRumbleRightOutput;
      this.currentConfig.bleRumblePwm = this.bleRumblePwm;
      this.currentConfig.bleRumbleThreshold = this.bleRumbleThreshold;
      this.connectionService.setConfig(this.currentConfig);
    }
  }

  // Rumble outputs that are set to on/off only on the Outputs page, so they can't follow PWM levels
  getOnOffRumbleOutputs(): number[] {
    const outputs = [this.bleRumbleLeftOutput, this.bleRumbleRightOutput]
      .filter((output, i, all) => output > 0 && all.indexOf(output) === i);
    const toyOptions = this.currentConfig ? this.currentConfig.toySpecialOption : [];
    return outputs.filter(output => (toyOptions[output - 1] & 0x08) !== 0);
  }

  onAxisChange() {
    if (this.currentConfig) {
      this.currentConfig.bleNudgeXAxis = this.bleNudgeXAxis;
      this.currentConfig.bleNudgeYAxis = this.bleNudgeYAxis;
      this.currentConfig.blePlungerAxis = this.blePlungerAxis;
      this.axisConflicts = getBleAxisConflicts(this.currentConfig);
      this.connectionService.setConfig(this.currentConfig);
    }
  }

  // Event handler for selection changes
  onSelectionChange() {
    this.buildSteamSettings();

    if (this.currentConfig) {
      this.currentConfig.steamMappings = { ...this.selectedValues };
      this.connectionService.setConfig(this.currentConfig);
    }
  }

  // Update which controls are currently pressed based on button states
  updatePressedControls() {
    this.pressedControlNames = [];
    this.pressedHighlightId = null;

    let highestButtonNumber = -1;
    let highestButtonControlName: string | null = null;

    // Check each button mapping to see if it's pressed
    for (const controlName of this.normalButtons) {
      const buttonNumber = this.selectedValues[controlName];
      if (buttonNumber !== null && buttonNumber >= 1 && buttonNumber <= 32) {
        const buttonIndex = buttonNumber - 1; // Convert to 0-based index
        if (this.buttonPressStates[buttonIndex]) {
          this.pressedControlNames.push(controlName);

          // Track the control with the highest button number (handles shift scenarios)
          if (buttonNumber > highestButtonNumber) {
            highestButtonNumber = buttonNumber;
            highestButtonControlName = controlName;
          }
        }
      }
    }

    // Only highlight the control mapped to the highest button number
    if (highestButtonControlName) {
      this.pressedHighlightId = this.controlHighlightIds[highestButtonControlName] || null;
      this.currentHighlightId = this.pressedHighlightId;
      this.isHighlightFromPress = true;
    } else {
      // No buttons pressed - clear highlight if it was from a button press
      if (this.isHighlightFromPress) {
        this.currentHighlightId = null;
        this.isHighlightFromPress = false;
      }
    }
  }

  // Check if a specific control is currently pressed
  // Only returns true for the control with the highest button number (handles shift scenarios)
  isControlPressed(controlName: string): boolean {
    if (this.pressedControlNames.length === 0) {
      return false;
    }

    // Find the control with the highest button number among all pressed controls
    let highestButtonNumber = -1;
    let highestButtonControlName: string | null = null;

    for (const pressedControlName of this.pressedControlNames) {
      const buttonNumber = this.selectedValues[pressedControlName];
      if (buttonNumber !== null && buttonNumber >= 1 && buttonNumber <= 32) {
        if (buttonNumber > highestButtonNumber) {
          highestButtonNumber = buttonNumber;
          highestButtonControlName = pressedControlName;
        }
      }
    }

    // Only highlight the control with the highest button number
    return controlName === highestButtonControlName;
  }

  // Get all currently pressed button numbers (1-32)
  getPressedButtons(): number[] {
    const pressedButtons: number[] = [];
    for (let i = 0; i < this.buttonPressStates.length; i++) {
      if (this.buttonPressStates[i]) {
        pressedButtons.push(i + 1); // Convert 0-based to 1-based
      }
    }
    return pressedButtons.sort((a, b) => a - b); // Sort numerically
  }

  // Check if a button number is mapped to any control
  isButtonMapped(buttonNum: number): boolean {
    for (const controlName of this.normalButtons) {
      if (this.selectedValues[controlName] === buttonNum) {
        return true;
      }
    }
    return false;
  }

  // Get the control name that a button is mapped to
  getMappedControl(buttonNum: number): string {
    for (const controlName of this.normalButtons) {
      if (this.selectedValues[controlName] === buttonNum) {
        return controlName;
      }
    }
    return '';
  }

  // Event handlers for mouse over and out to highlight areas
  onMouseOver(controlName: string) {
    console.log('Mouse over:', controlName);
    // Only set hover highlight if not currently showing a button press
    if (!this.isHighlightFromPress) {
      this.currentHighlightId = this.controlHighlightIds[controlName] || null;
    }
  }

  onMouseOut() {
    // Only clear highlight if it's from hover (not from button press)
    if (!this.isHighlightFromPress) {
      this.currentHighlightId = null;
    }
  }
}
