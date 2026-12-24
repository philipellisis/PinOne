import { Component, OnInit, OnDestroy } from '@angular/core';
import { ComPortData, ConnectionService, MessageType } from '../shared/connection.service';
import { Subscription } from 'rxjs';
import { ADMIN } from '../shared/models';
import { ChangeDetectorRef } from '@angular/core';
import { BoardConfiguration } from '../shared/board-configuration';
import { InputPill, PHYSICAL_INPUT_COUNT, getInputPills } from '../shared/input-features';
import { USB_AXIS_OPTIONS, getUsbAxisConflicts } from '../shared/axis-conflicts';
import { MatDialog } from '@angular/material/dialog';
import { InputOptionsDialogComponent, InputOptionsDialogData } from '../input-options-dialog/input-options-dialog.component';
import { NameEditDialogComponent } from '../name-edit-dialog/name-edit-dialog.component';
declare const window: any; 
interface InputData {
  toggleState: boolean,
  pills: InputPill[],
  mappingLabel: string
}
@Component({
  selector: 'app-inputs',
  templateUrl: './inputs.component.html',
  styleUrl: './inputs.component.scss'
})


export class InputsComponent implements OnInit, OnDestroy {
  debounceOptions: number[] = Array.from({ length: 256 }, (_, i) => i);
  shiftButtonOptions: number[] = Array.from({ length: PHYSICAL_INPUT_COUNT }, (_, i) => i);
  allButtonOptions: number[] = Array.from({ length: 32 }, (_, i) => i);
  config: BoardConfiguration | null = null;
  private configSubscription: Subscription | null = null;
  private comPortDataSubscription: Subscription | null = null;
  comPortData: ComPortData | null = null;
  inputs: InputData[] = [];
  debounceTime: number = 0;
  keyboardMode: number = 1;
  keyboardModeOptions = [
    { value: 1, label: 'Keyboard only' },
    { value: 2, label: 'Keyboard + Gamepad' }
  ];
  shiftButton: number = 0;

  // Button lock: only the allowed buttons work while the lock is active.
  // buttonLockButton is 0-31, or 33 for "Disabled" (mirrors the night mode UI).
  buttonLockButton: number = 33;
  buttonLockToggleOption: number = 1; // 0 = active while held, 1 = push to toggle
  buttonLockAllowed: number[] = [];
  buttonLockActive: boolean = false;

  // USB gamepad axis assignments
  axisOptions = USB_AXIS_OPTIONS;
  usbNudgeXAxis: number = 0;
  usbNudgeYAxis: number = 1;
  usbPlungerAxis: number = 2;
  usbVelocityXAxis: number = 3;
  usbVelocityYAxis: number = 4;
  axisConflicts: string[] = [];

  // Input profiles
  profileCount: number = 0;
  profileCountOptions = [0, 1, 2, 3];
  profileSwitchButton: number = 8;
  profileSwitchHoldTime: number = 5000;
  profileHoldTimeOptions: number[] = Array.from({ length: 21 }, (_, i) => i * 500);
  // Which profile is currently being edited in the UI (0 = default, 1-3 = additional).
  // Independent of the board's runtime activeProfile.
  editingProfile: number = 0;
  profileNotifyOutputSelections: number[] = [];
  profileNotifyPulseCount: number = 3;

  // Pre-built, stable array (not a getter) so *ngFor/mat-select see the same object
  // references across change-detection cycles instead of "new" items every time -
  // recomputed only when profileCount actually changes (see rebuildProfileEditOptions).
  profileEditOptions: { value: number, label: string }[] = [{ value: 0, label: 'Default Profile' }];

  private rebuildProfileEditOptions(): void {
    const options = [{ value: 0, label: 'Default Profile' }];
    const count = InputsComponent.clampProfileCount(this.profileCount);
    for (let i = 1; i <= count; i++) {
      options.push({ value: i, label: `Profile ${i + 1}` });
    }
    this.profileEditOptions = options;
  }

  // Coerces any value (including a stale/undefined/out-of-range one read from a device)
  // into a safe 0-3 profile count, so nothing downstream can loop or index unbounded.
  private static clampProfileCount(value: number): number {
    if (!Number.isFinite(value)) return 0;
    return Math.min(Math.max(Math.trunc(value), 0), 3);
  }

  constructor(
    private connectionService: ConnectionService,
    private cdr: ChangeDetectorRef,
    private dialog: MatDialog
  ) {}

  ngOnInit(): void {
    window.electronAPI.enableAdmin(ADMIN.BUTTONS);

    // Initialize inputs array with default values for all 32 inputs
    for (let i = 0; i < 32; i++) {
      this.inputs.push({
        toggleState: false,
        pills: [],
        mappingLabel: `Input ${i + 1}`  // Will be updated when config loads
      });
    }

    this.configSubscription = this.connectionService.config$.subscribe(config => {
      this.config = config;
      console.log('Received config:', this.config);
      // Update outputs array with data from config
      if (this.config) {
        // Defensively clamp/normalize profile fields in case a device is running older
        // firmware or has stale/partial data for these new fields - avoids any chance
        // of an out-of-range profileCount driving an out-of-bounds array access below.
        this.profileCount = InputsComponent.clampProfileCount(this.config.profileCount);
        this.config.profileCount = this.profileCount;
        this.rebuildProfileEditOptions();
        this.profileSwitchButton = this.config.profileSwitchButton >= 0 && this.config.profileSwitchButton <= 31
          ? this.config.profileSwitchButton : 8;
        this.profileSwitchHoldTime = this.profileHoldTimeOptions.includes(this.config.profileSwitchHoldTime)
          ? this.config.profileSwitchHoldTime : 5000;
        if (!(this.editingProfile >= 0) || this.editingProfile > this.profileCount) {
          this.editingProfile = 0;
        }

        for (let i = 0; i < 32; i++) {
          this.inputs[i].mappingLabel = this.getInputName(i);
        }
        this.refreshPills();
        this.debounceTime = this.config.buttonDebounceCounter;
        this.keyboardMode = BoardConfiguration.normalizeKeyboardMode(this.config.disableButtonPressWhenKeyboardEnabled);
        this.shiftButton = this.config.shiftButton;
        const lockRaw = this.config.buttonLockButton;
        this.buttonLockButton = lockRaw < 64 ? lockRaw % 32 : 33;
        this.buttonLockToggleOption = lockRaw >= 32 && lockRaw < 64 ? 1 : (lockRaw < 32 ? 0 : 1);
        this.buttonLockAllowed = [...(this.config.buttonLockAllowedButtons || [])];
        this.loadProfileNotifySettings();
        this.usbNudgeXAxis = this.config.usbNudgeXAxis;
        this.usbNudgeYAxis = this.config.usbNudgeYAxis;
        this.usbPlungerAxis = this.config.usbPlungerAxis;
        this.usbVelocityXAxis = this.config.usbVelocityXAxis;
        this.usbVelocityYAxis = this.config.usbVelocityYAxis;
        this.axisConflicts = getUsbAxisConflicts(this.config);
        this.cdr.detectChanges();
      }
    });

    this.comPortDataSubscription = this.connectionService.comPortData$.subscribe(data => {
      this.comPortData = data;
      if (this.comPortData && this.comPortData.type == MessageType.BUTTONS && this.comPortData.buttons) {
        // Update outputs array with data from comPortData
        for (let i = 0; i < this.comPortData.buttons.length && i < 32; i++) {
          this.inputs[i].toggleState = Boolean(this.comPortData.buttons[i]);
          // Update toggleState if available in comPortData
          // this.outputs[i].toggleState = this.comPortData.outputs[i].toggleState;
        }
        // 33rd value is the button lock state
        this.buttonLockActive = this.comPortData.buttons[32] === 1;
      }
      if (this.comPortData && this.comPortData.type == MessageType.RESPONSE && this.comPortData.message == 'S') {
        console.log('Config received by board');
        window.electronAPI.enableAdmin(ADMIN.BUTTONS);
      }
      //console.log('Received data in outputs component:', data);
      this.cdr.detectChanges();
    });
  }

  ngOnDestroy(): void {
    window.electronAPI.enableAdmin(ADMIN.OFF);
    // Unsubscribe when the component is destroyed
    if (this.comPortDataSubscription) {
      this.comPortDataSubscription.unsubscribe();
      this.comPortDataSubscription = null;
    }
    if (this.configSubscription) {
      this.configSubscription.unsubscribe();
      this.configSubscription = null;
    }
  }



  private refreshPills(): void {
    if (!this.config) return;
    for (let i = 0; i < 32; i++) {
      this.inputs[i].pills = getInputPills(this.config, i, this.editingProfile);
    }
  }

  onOpenOptions(index: number): void {
    if (!this.config) return;
    const data: InputOptionsDialogData = {
      config: this.config,
      input: index,
      name: this.getInputName(index),
      profile: this.editingProfile,
      profileLabel: this.profileCount > 0 ? this.profileEditOptions[this.editingProfile].label : ''
    };
    this.dialog.open(InputOptionsDialogComponent, { width: '600px', maxWidth: '95vw', autoFocus: 'dialog', data });
  }

  updateConfig(): void {
    if (this.config) {
      this.config.buttonDebounceCounter = this.debounceTime;
      this.config.disableButtonPressWhenKeyboardEnabled = this.keyboardMode;
      this.config.shiftButton = this.shiftButton;
      this.connectionService.setConfig(this.config);
    }
  }

  onAxisChange(): void {
    if (!this.config) return;
    this.config.usbNudgeXAxis = this.usbNudgeXAxis;
    this.config.usbNudgeYAxis = this.usbNudgeYAxis;
    this.config.usbPlungerAxis = this.usbPlungerAxis;
    this.config.usbVelocityXAxis = this.usbVelocityXAxis;
    this.config.usbVelocityYAxis = this.usbVelocityYAxis;
    this.axisConflicts = getUsbAxisConflicts(this.config);
    this.connectionService.setConfig(this.config);
  }

  onButtonLockChange(): void {
    if (!this.config) return;
    if (this.buttonLockButton === 33) {
      this.config.buttonLockButton = 255;
    } else {
      this.config.buttonLockButton = this.buttonLockToggleOption === 0
        ? this.buttonLockButton
        : this.buttonLockButton + 32;
    }
    this.config.buttonLockAllowedButtons = [...this.buttonLockAllowed].sort((a, b) => a - b);
    this.connectionService.setConfig(this.config);
  }

  // True when the lock is engaged and this input is not in the allowed set.
  isInputLocked(index: number): boolean {
    return this.buttonLockActive
      && this.buttonLockButton !== 33
      && index !== this.buttonLockButton
      && !this.buttonLockAllowed.includes(index);
  }

  onProfileCountChange(): void {
    if (!this.config) return;
    // A profile that is turned on starts with the default profile's plunger and tilt
    // events, unless it already has its own
    const unset = BoardConfiguration.defaultEventButtons().join();
    for (let p = this.config.profileCount + 1; p <= this.profileCount; p++) {
      if (this.config.eventButtons[p].join() === unset) {
        this.config.eventButtons[p] = [...this.config.eventButtons[0]];
      }
    }
    this.config.profileCount = this.profileCount;
    this.rebuildProfileEditOptions();
    if (this.editingProfile > this.profileCount) {
      this.onEditingProfileChange(0);
    }
    this.connectionService.setConfig(this.config);
  }

  onProfileSwitchButtonChange(): void {
    if (!this.config) return;
    this.config.profileSwitchButton = this.profileSwitchButton;
    this.connectionService.setConfig(this.config);
  }

  onProfileSwitchHoldTimeChange(): void {
    if (!this.config) return;
    this.config.profileSwitchHoldTime = this.profileSwitchHoldTime;
    this.connectionService.setConfig(this.config);
  }

  // Switches which profile's inputs and notification settings are shown for editing.
  // Doesn't touch the board's runtime active profile.
  onEditingProfileChange(profileIndex: number): void {
    this.editingProfile = profileIndex;
    if (!this.config) return;
    this.refreshPills();
    this.loadProfileNotifySettings();
    this.cdr.detectChanges();
  }

  private loadProfileNotifySettings(): void {
    if (!this.config) return;
    const base = this.editingProfile * 4;
    this.profileNotifyOutputSelections = (this.config.profileNotifyOutputs || [])
      .slice(base, base + 4)
      .filter(outputId => outputId > 0);
    this.profileNotifyPulseCount = (this.config.profileNotifyPulseCount || [])[this.editingProfile] || 3;
  }

  onProfileNotifyOutputsChange(selected: number[]): void {
    if (!this.config) return;
    const limited = selected.slice(0, 4);
    this.profileNotifyOutputSelections = limited;
    const base = this.editingProfile * 4;
    for (let i = 0; i < 4; i++) {
      this.config.profileNotifyOutputs[base + i] = limited[i] ?? 0;
    }
    this.connectionService.setConfig(this.config);
  }

  onProfileNotifyPulseCountChange(): void {
    if (!this.config) return;
    this.config.profileNotifyPulseCount[this.editingProfile] = this.profileNotifyPulseCount;
    this.connectionService.setConfig(this.config);
  }

  getInputName(index: number): string {
    if (this.config && this.config.inputNames && this.config.inputNames[index]) {
      return this.config.inputNames[index];
    }
    return `Input ${index + 1}`;
  }

  onEditInputName(index: number): void {
    const dialogRef = this.dialog.open(NameEditDialogComponent, {
      width: '400px',
      data: {
        title: `Edit Input ${index + 1} Name`,
        currentName: this.getInputName(index)
      }
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result && this.config) {
        this.config.inputNames[index] = result;
        this.inputs[index].mappingLabel = result;
        this.connectionService.setConfig(this.config);
        this.cdr.detectChanges();
      }
    });
  }
}