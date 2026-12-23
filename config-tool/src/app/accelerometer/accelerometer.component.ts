import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { ComPortData, ConnectionService, MessageType } from '../shared/connection.service';
import { Subscription } from 'rxjs';
import { ADMIN } from '../shared/models';
import { BoardConfiguration } from '../shared/board-configuration';
import { getConflictMessagesForGroup } from '../shared/button-conflicts';

declare const window: any;

@Component({
  selector: 'app-accelerometer',
  templateUrl: './accelerometer.component.html',
  styleUrls: ['./accelerometer.component.scss']
})
export class AccelerometerComponent implements OnInit, OnDestroy {
  currentAccelerometerPosition: number = 400;
  currentAccelerometerYPosition: number = 400;
  accelerometerMaxPosition: number = 800;
  accelerometerMaxYPosition: number = 800;
  accelerometerDeadPosition: number = 0;
  accelerometerTiltPosition: number = 400;
  accelerometerTiltYPosition: number = 400;
  accelerometerSensitivity: number = 1;
  // Flags only (bit 4 = pins up, bit 8 = mounted on side) plus the nearest 90
  // degree orientation in the low bits for older firmware.
  orientation: number = 0;
  // Board rotation for the X/Y axes, in degrees (0-355, 5 degree steps).
  // 0 = USB facing back, 90 = right, 180 = front, 270 = left.
  orientationDegrees: number = 0;
  // Extra rotation for the Y/Z axis only, in degrees (-180 to 175, 5 degree steps).
  axisOffsetDegrees: number = 0;
  readonly rotationStepDegrees = 5;
  readonly orientationQuickPicks = [
    { label: 'USB Back', degrees: 0 },
    { label: 'USB Right', degrees: 90 },
    { label: 'USB Front', degrees: 180 },
    { label: 'USB Left', degrees: 270 }
  ];
  pinsFacingUp: boolean = false;
  mountedOnSide: boolean = false;
  tiltButtonEnabled: boolean = false;
  tiltSuppression: number = 0;
  tiltButtonUp: number = 9;
  tiltButtonDown: number = 10;
  tiltButtonLeft: number = 11;
  tiltButtonRight: number = 12;

  velocityEnabled: boolean = false;
  velocityDecayTime: number = 100;
  velocityScale: number = 160;

  softLimitEnabled: boolean = false;
  softLimitKnee: number = 60;

  // Simulated velocity in mm/s, integrated here from the live acceleration with
  // the decay time and scale currently on screen, so changes show immediately
  // without saving. It follows the firmware's method (decay, then add the new
  // acceleration) but runs at the rate samples arrive, so it is an approximation
  // intended for calibration rather than an exact copy of the board's output.
  velocityXmmPerSec: number = 0;
  velocityYmmPerSec: number = 0;
  private lastVelocityTime: number | null = null;
  private lastVelocityAccelX: number = 0;
  private lastVelocityAccelY: number = 0;

  isRecordingMax: boolean = false;
  isRecordingTilt: boolean = false;
  isRecordingDeadZone: boolean = false;

  config: BoardConfiguration | null = null;
  private configSubscription: Subscription | null = null;
  private comPortDataSubscription: Subscription | null = null;
  comPortData: ComPortData | null = null;

  tiltSuppressionOptions: number[] = Array.from({ length: 256 }, (_, i) => i);
  tiltDirectionButtonOptions: number[] = Array.from({ length: 32 }, (_, i) => i);

  constructor(private connectionService: ConnectionService, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    window.electronAPI.enableAdmin(ADMIN.ACCEL);

    this.configSubscription = this.connectionService.config$.subscribe(config => {
      this.config = config;
      console.log('Received config:', this.config);
      if (this.config) {
        console.log('Received config max:', this.config.accelerometerMax);
        this.accelerometerMaxPosition = this.config.accelerometerMax;
        this.accelerometerMaxYPosition = this.config.accelerometerMaxY;
        this.accelerometerDeadPosition = this.config.accelerometerDeadZone;
        this.accelerometerTiltPosition = this.config.accelerometerTilt;
        this.accelerometerTiltYPosition = this.config.accelerometerTiltY;
        this.accelerometerSensitivity = this.config.accelerometerMultiplier;

        
        this.orientation = this.config.orientation;
        this.pinsFacingUp = (this.orientation & 4) !== 0;
        this.mountedOnSide = (this.orientation & 8) !== 0;
        this.orientationDegrees = (this.config.orientationRotation % 72) * this.rotationStepDegrees;
        this.axisOffsetDegrees = this.stepsToSignedDegrees(this.config.axisRotationOffset);

        this.tiltButtonEnabled = this.config.tiltButton === 23;
        this.tiltSuppression = this.config.tiltSuppression;
        this.tiltButtonUp = this.config.tiltButtonUp;
        this.tiltButtonDown = this.config.tiltButtonDown;
        this.tiltButtonLeft = this.config.tiltButtonLeft;
        this.tiltButtonRight = this.config.tiltButtonRight;

        this.velocityEnabled = this.config.accelerometerVelocityEnabled;
        this.velocityDecayTime = Math.min(this.config.accelerometerVelocityDecayTime, 500);
        this.velocityScale = this.config.accelerometerVelocityScale;
        this.softLimitEnabled = this.config.accelerometerSoftLimitEnabled;
        this.softLimitKnee = this.config.accelerometerSoftLimitKnee;
        console.log('Orientation:', this.orientation, this.orientationDegrees, this.axisOffsetDegrees);

        this.cdr.detectChanges();
      }
    });

    this.comPortDataSubscription = this.connectionService.comPortData$.subscribe(data => {
      this.comPortData = data;
      if (
        this.comPortData &&
        this.comPortData.type === MessageType.ACCEL &&
        this.comPortData.accelActual !== undefined
      ) {
        // Show the unsaved orientation settings live by running the board's
        // raw readings through the same transform the firmware applies. Falls
        // back to the board's own (saved-settings) values when that isn't
        // possible, e.g. older firmware, or "mounted on side" was just toggled.
        const preview = this.getPreviewPosition(this.comPortData);
        this.currentAccelerometerPosition = preview ? preview.x : this.comPortData.accelActual.x;
        this.currentAccelerometerYPosition = preview ? preview.y : this.comPortData.accelActual.y;

        // Velocity uses the acceleration before the soft limit, as on the board
        this.stepVelocitySimulation(this.currentAccelerometerPosition, this.currentAccelerometerYPosition);

        const absX = Math.abs(this.currentAccelerometerPosition);
        const absY = Math.abs(this.currentAccelerometerYPosition);

        if (this.isRecordingMax) {
          if (absX > this.accelerometerMaxPosition) this.accelerometerMaxPosition = absX;
          if (absY > this.accelerometerMaxYPosition) this.accelerometerMaxYPosition = absY;
        }
        if (this.isRecordingTilt) {
          if (absX > this.accelerometerTiltPosition) this.accelerometerTiltPosition = absX;
          if (absY > this.accelerometerTiltYPosition) this.accelerometerTiltYPosition = absY;
        }
        if (this.isRecordingDeadZone) {
          const peak = Math.max(absX, absY);
          if (peak > this.accelerometerDeadPosition) this.accelerometerDeadPosition = peak;
        }

        this.cdr.detectChanges();
      }
      if (this.comPortData && this.comPortData.type == MessageType.RESPONSE && this.comPortData.message == 'S') {
        console.log('Config received by board');
        window.electronAPI.enableAdmin(ADMIN.ACCEL);
      }
    });
  }

  toggleRecordMax(): void {
    if (this.isRecordingMax) {
      this.isRecordingMax = false;
      this.updateConfig();
    } else {
      this.isRecordingMax = true;
      this.isRecordingTilt = false;
      this.isRecordingDeadZone = false;
      this.accelerometerMaxPosition = 1;
      this.accelerometerMaxYPosition = 1;
    }
  }

  toggleRecordTilt(): void {
    if (this.isRecordingTilt) {
      this.isRecordingTilt = false;
      this.updateConfig();
    } else {
      this.isRecordingTilt = true;
      this.isRecordingMax = false;
      this.isRecordingDeadZone = false;
      this.accelerometerTiltPosition = 1;
      this.accelerometerTiltYPosition = 1;
    }
  }

  toggleRecordDeadZone(): void {
    if (this.isRecordingDeadZone) {
      this.isRecordingDeadZone = false;
      this.updateConfig();
    } else {
      this.isRecordingDeadZone = true;
      this.isRecordingMax = false;
      this.isRecordingTilt = false;
      this.accelerometerDeadPosition = 1;
    }
  }

  ngOnDestroy(): void {
    window.electronAPI.enableAdmin(ADMIN.OFF);
    if (this.comPortDataSubscription) {
      this.comPortDataSubscription.unsubscribe();
      this.comPortDataSubscription = null;
    }
    if (this.configSubscription) {
      this.configSubscription.unsubscribe();
      this.configSubscription = null;
    }
  }

  updateConfig(): void {
    if (this.config) {
      this.config.accelerometerMax = this.accelerometerMaxPosition;
      this.config.accelerometerMaxY = this.accelerometerMaxYPosition;
      this.config.accelerometerDeadZone = this.accelerometerDeadPosition;
      this.config.accelerometerTilt = this.accelerometerTiltPosition;
      this.config.accelerometerTiltY = this.accelerometerTiltYPosition;
      this.config.accelerometerMultiplier = this.accelerometerSensitivity;
      this.config.orientation = this.orientation;
      this.config.orientationRotation = this.degreesToSteps(this.orientationDegrees);
      this.config.axisRotationOffset = this.degreesToSteps(this.axisOffsetDegrees);
      this.config.tiltButton = this.tiltButtonEnabled ? 23 : 24;
      this.config.tiltSuppression = this.tiltSuppression;
      this.config.tiltButtonUp = this.tiltButtonUp;
      this.config.tiltButtonDown = this.tiltButtonDown;
      this.config.tiltButtonLeft = this.tiltButtonLeft;
      this.config.tiltButtonRight = this.tiltButtonRight;
      this.config.accelerometerVelocityEnabled = this.velocityEnabled;
      this.config.accelerometerVelocityDecayTime = this.velocityDecayTime;
      this.config.accelerometerVelocityScale = this.velocityScale;
      this.config.accelerometerSoftLimitEnabled = this.softLimitEnabled;
      this.config.accelerometerSoftLimitKnee = this.softLimitKnee;
      this.connectionService.setConfig(this.config);
    }
  }

  updateOrientation(): void {
    // Low two bits keep the nearest 90 degree orientation so older firmware
    // still behaves sensibly; current firmware uses the rotation fields.
    const nearestQuarter = Math.round(this.orientationDegrees / 90) % 4;
    this.orientation = nearestQuarter + (this.pinsFacingUp ? 4 : 0) + (this.mountedOnSide ? 8 : 0);
    if (this.config) {
      this.config.orientation = this.orientation;
      this.updateConfig();
    }
  }

  // What would be sent on the Rx/Ry axes, as the board does it: velocity (mm/s)
  // times the scale, limited to the signed 16-bit range.
  private scaledVelocity(mmPerSec: number): number {
    const scaled = Math.trunc(mmPerSec * this.velocityScale);
    return Math.max(-32768, Math.min(32767, scaled));
  }

  get velocityXOutput(): number {
    return this.scaledVelocity(this.velocityXmmPerSec);
  }

  get velocityYOutput(): number {
    return this.scaledVelocity(this.velocityYmmPerSec);
  }

  // VPX reads the axis as -1..1 (value / 32768) and multiplies by the sensor's
  // "Unit scale" to get m/s, so the matching unit scale is 32768 / (scale * 1000).
  get vpxVelocityUnitScale(): string {
    return this.velocityScale > 0 ? (32.768 / this.velocityScale).toFixed(4) : '-';
  }

  // VPX 10.8.0 ("Analog Nudge Input is Velocity") has no unit scale. It reads the
  // axis as +-0.5 (DirectInput +-65536 / 131073), times X/Y-Gain and the hidden
  // NudgeSensitivity factor (default 0.5), as table velocity in VP units per 10 ms
  // (1 VPU = 0.53975 mm). This is the X/Y-Gain % that makes that equal real mm/s.
  get vpx1080GainPercent(): number {
    return this.velocityScale > 0 ? Math.round(242842 / this.velocityScale) : 0;
  }

  // Velocity at which the Rx/Ry output clips. Nudges past this all look the
  // same to VPX, so keep it well above a firm nudge (roughly 100-150 mm/s).
  get velocityClipMmPerSec(): number {
    return this.velocityScale > 0 ? Math.round(32767 / this.velocityScale) : 0;
  }

  // Bars grow from the centre, left for negative and right for positive.
  velocityBarLeft(output: number): number {
    const percent = Math.min(Math.abs(output) / 32767, 1) * 50;
    return output >= 0 ? 50 : 50 - percent;
  }

  velocityBarWidth(output: number): number {
    return Math.min(Math.abs(output) / 32767, 1) * 50;
  }

  // Full-scale range of the accelerometer in g for the saved sensitivity value.
  // Uses the firmware's encoding (0 = +-16g ... 3 = +-2g), see
  // MPU6050::setAccelerometerRange / Accelerometer::getGRange.
  private get accelerometerGRange(): number {
    switch (this.accelerometerSensitivity) {
      case 1: return 8;
      case 2: return 4;
      case 3: return 2;
      default: return 16;
    }
  }

  // Advance the velocity simulation by one received sample. Mirrors
  // Accelerometer::updateVelocity() on the firmware: decay the existing velocity
  // by the half-life, then add the acceleration's contribution over the elapsed
  // time. Samples arrive far slower than the board's loop, so the acceleration is
  // averaged between consecutive samples to keep short nudges from being missed.
  private stepVelocitySimulation(accelX: number, accelY: number): void {
    if (!this.velocityEnabled) {
      this.resetVelocitySimulation();
      return;
    }

    const now = performance.now();
    const previous = this.lastVelocityTime;
    const previousX = this.lastVelocityAccelX;
    const previousY = this.lastVelocityAccelY;
    this.lastVelocityTime = now;
    this.lastVelocityAccelX = accelX;
    this.lastVelocityAccelY = accelY;

    if (previous === null) {
      return; // first sample, just establish the time baseline
    }

    const dt = (now - previous) / 1000;
    if (dt <= 0 || dt > 1) {
      return; // stalled or paused, same guard as the firmware
    }

    if (this.velocityDecayTime > 0) {
      const decay = Math.pow(0.5, dt / (this.velocityDecayTime / 1000));
      this.velocityXmmPerSec *= decay;
      this.velocityYmmPerSec *= decay;
    }

    // counts -> mm/s^2 (full scale is 32768 counts at the selected g range)
    const countsToMmPerSec2 = (this.accelerometerGRange / 32768) * 9806.65;
    this.velocityXmmPerSec += ((previousX + accelX) / 2) * countsToMmPerSec2 * dt;
    this.velocityYmmPerSec += ((previousY + accelY) / 2) * countsToMmPerSec2 * dt;
  }

  private resetVelocitySimulation(): void {
    this.velocityXmmPerSec = 0;
    this.velocityYmmPerSec = 0;
    this.lastVelocityTime = null;
  }

  // True when "mounted on side" has been changed but not saved to the board yet.
  // The board picks which sensor axis feeds Y based on the saved setting, so the
  // live preview can't show this change until it is saved.
  previewWaitingForSave = false;

  // Mirrors Accelerometer::accelerometerRead()/applyOrientationTransform() on the
  // firmware, using the settings currently on screen instead of the saved ones.
  // Returns null when a preview can't be computed.
  private getPreviewPosition(data: ComPortData): { x: number; y: number } | null {
    this.previewWaitingForSave = false;

    if (!data.accel || !Number.isFinite(data.accel.x) || !Number.isFinite(data.accel.y)) {
      return null;
    }
    if (data.accelMountedOnSide === undefined) {
      return null; // firmware doesn't report enough to preview safely
    }
    if (data.accelMountedOnSide !== this.mountedOnSide) {
      this.previewWaitingForSave = true;
      return null;
    }

    // Dead zone first, on the raw offset-corrected readings
    let x = Math.abs(data.accel.x) < this.accelerometerDeadPosition ? 0 : data.accel.x;
    let y = Math.abs(data.accel.y) < this.accelerometerDeadPosition ? 0 : data.accel.y;

    // Fixed 90 degree rotation for this board revision, then pins-up mirroring
    const preX = -y;
    const preY = x;
    const mirroredX = this.pinsFacingUp ? -preX : preX;

    const toRad = Math.PI / 180;
    const angleX = this.orientationDegrees * toRad;
    const angleY = this.yzAxisDegrees * toRad;
    x = mirroredX * Math.cos(angleX) - preY * Math.sin(angleX);
    y = mirroredX * Math.sin(angleY) + preY * Math.cos(angleY);

    return { x: this.roundAndClamp(x), y: this.roundAndClamp(y) };
  }

  private roundAndClamp(value: number): number {
    const rounded = Math.sign(value) * Math.round(Math.abs(value));
    return Math.max(-32767, Math.min(32767, rounded));
  }

  setOrientationDegrees(degrees: number): void {
    this.orientationDegrees = degrees;
    this.updateOrientation();
  }

  // Angle of the X axis marker and board photo, in CSS degrees. The photo has
  // the USB port on the right, so it is turned -90 to show "USB back" at 0.
  get boardImageRotation(): number {
    return this.orientationDegrees - 90;
  }

  get yzAxisDegrees(): number {
    return this.orientationDegrees + this.axisOffsetDegrees;
  }

  private degreesToSteps(degrees: number): number {
    const steps = Math.round(degrees / this.rotationStepDegrees);
    return ((steps % 72) + 72) % 72;
  }

  // Firmware stores 0-71 steps; show the offset as -180..175 so small
  // corrections either way are easy to enter.
  private stepsToSignedDegrees(steps: number): number {
    const wrapped = ((steps % 72) + 72) % 72;
    return (wrapped >= 36 ? wrapped - 72 : wrapped) * this.rotationStepDegrees;
  }

  get tiltButtonConflicts(): string[] {
    if (!this.config || !this.tiltButtonEnabled) {
      return [];
    }
    return getConflictMessagesForGroup(this.config, 'tilt');
  }

  get isTiltConfigurationIncomplete(): boolean {
    if (!this.tiltButtonEnabled) {
      return false;
    }
    return this.tiltButtonUp === undefined || this.tiltButtonUp === null ||
           this.tiltButtonDown === undefined || this.tiltButtonDown === null ||
           this.tiltButtonLeft === undefined || this.tiltButtonLeft === null ||
           this.tiltButtonRight === undefined || this.tiltButtonRight === null;
  }

  // The accelerometer chip responds on 0x6A or 0x6B depending on how its SA0 pin
  // is wired, so either address counts as connected - see MPU6050.cpp on the firmware.
  get mpuConnectionStatus(): { text: string; icon: string; statusClass: string } | null {
    if (!this.config) {
      return null;
    }
    const state = this.config.mpuState;
    if (state === 0) {
      return { text: 'Not Connected', icon: 'link_off', statusClass: 'status-disconnected' };
    }
    return { text: 'Connected', icon: 'link', statusClass: 'status-connected' };
  }
}
