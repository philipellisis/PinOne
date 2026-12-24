import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { ComPortData, ConnectionService, MessageType } from '../shared/connection.service';
import { Subscription } from 'rxjs';
import { ADMIN } from '../shared/models';
import { BoardConfiguration } from '../shared/board-configuration';
import { getConflictMessagesForGroup } from '../shared/button-conflicts';

declare const window: any;

@Component({
  selector: 'app-plunger',
  templateUrl: './plunger.component.html',
  styleUrls: ['./plunger.component.scss']
})
export class PlungerComponent implements OnInit, OnDestroy {
  // Plunger positions are in millivolts (0-3300) as reported by the board
  currentPlungerPosition: number = 1650;
  plungerMaxPosition: number = 2716;
  plungerMinPosition: number = 0;
  plungerRestingPosition: number = 655;
  plungerLaunchButton: number = 1;
  averageReadings: number = 0;
  pushButtonOnMin: boolean = false;
  pushButtonOnMax: boolean = false;
  DisablePlungerWhenNotMoving: boolean = false;
  PlungerQuickRelease: number = 0;
  DisableAccelerometerOnPlunger: boolean = false;
  plungerRestingDeadZone: number = 161;
  velocityEnabled: boolean = false;

  calibrationMode: boolean = false;

  config: BoardConfiguration | null = null;
  private configSubscription: Subscription | null = null;
  private comPortDataSubscription: Subscription | null = null;
  comPortData: ComPortData | null = null;

  averageReadingsOptions: number[] = Array.from({ length: 30 }, (_, i) => i);
  plungerLaunchButtonOptions: number[] = Array.from({ length: 24 }, (_, i) => i);

  // Plunger stability tracking
  private lastPlungerPosition: number = 0;
  private lastSignificantMovementTime: number = Date.now();
  private stabilityCheckInterval: NodeJS.Timeout | null = null;
  showCalibrationWarning: boolean = false;

  constructor(private connectionService: ConnectionService, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    window.electronAPI.enableAdmin(ADMIN.PLUNGER);

    // Start stability check interval
    this.stabilityCheckInterval = setInterval(() => {
      this.checkPlungerStability();
    }, 1000); // Check every second

    this.configSubscription = this.connectionService.config$.subscribe(config => {
      this.config = config;
      console.log('Received config:', this.config);
      if (this.config) {
        this.plungerMaxPosition = this.config.plungerMax;
        this.plungerMinPosition = this.config.plungerMin;
        this.plungerRestingPosition = this.config.plungerMid;
        this.plungerLaunchButton = this.config.plungerLaunchButton;
        this.averageReadings = this.config.plungerAverageRead;
        this.pushButtonOnMax = this.config.buttonOption === 1 || this.config.buttonOption === 3;
        this.pushButtonOnMin = this.config.buttonOption >= 2;
        this.DisablePlungerWhenNotMoving = this.config.disablePlungerWhenNotInUse;
        this.PlungerQuickRelease = this.config.enablePlungerQuickRelease;
        this.DisableAccelerometerOnPlunger = this.config.disableAccelOnPlungerMove;
        this.plungerRestingDeadZone = this.config.plungerRestingDeadZone;
        this.velocityEnabled = this.config.plungerVelocityEnabled;

        this.cdr.detectChanges();
      }
    });

    this.comPortDataSubscription = this.connectionService.comPortData$.subscribe(data => {
      this.comPortData = data;
      if (
        this.comPortData &&
        this.comPortData.type === MessageType.PLUNGER &&
        this.comPortData.plunger !== undefined
      ) {
        this.currentPlungerPosition = this.comPortData.plunger;

        // Check if plunger moved significantly (more than 130 mV)
        const movementDelta = Math.abs(this.currentPlungerPosition - this.lastPlungerPosition);
        if (movementDelta > 130) {
          this.lastSignificantMovementTime = Date.now();
        }
        this.lastPlungerPosition = this.currentPlungerPosition;

        if (this.calibrationMode) {
          if (this.currentPlungerPosition < this.plungerMinPosition) {
            this.plungerMinPosition = this.currentPlungerPosition;
          }
          if (this.currentPlungerPosition > this.plungerMaxPosition) {
            this.plungerMaxPosition = this.currentPlungerPosition;
          }
        }
        this.cdr.detectChanges();
      }
      if (this.comPortData && this.comPortData.type == MessageType.RESPONSE && this.comPortData.message == 'S') {
        console.log('Config received by board');
        window.electronAPI.enableAdmin(ADMIN.PLUNGER);
      }
    });
  }

  ngOnDestroy(): void {
    window.electronAPI.enableAdmin(ADMIN.OFF);

    // Clear stability check interval
    if (this.stabilityCheckInterval) {
      clearInterval(this.stabilityCheckInterval);
      this.stabilityCheckInterval = null;
    }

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
      this.config.plungerAverageRead = this.averageReadings;
      this.config.plungerLaunchButton = this.plungerLaunchButton;
      this.config.plungerMax = this.plungerMaxPosition;
      this.config.plungerMin = this.plungerMinPosition;
      this.config.plungerMid = this.plungerRestingPosition;

      let buttonOption = 0;
      if (this.pushButtonOnMin && this.pushButtonOnMax) {
        buttonOption = 3;
      } else if (this.pushButtonOnMax) {
        buttonOption = 1;
      } else if (this.pushButtonOnMin) {
        buttonOption = 2;
      } else {
        buttonOption = 0;
      }
      this.config.buttonOption = buttonOption;

      this.config.disablePlungerWhenNotInUse = this.DisablePlungerWhenNotMoving;
      this.config.enablePlungerQuickRelease = this.PlungerQuickRelease;
      this.config.disableAccelOnPlungerMove = this.DisableAccelerometerOnPlunger;
      this.config.plungerRestingDeadZone = this.plungerRestingDeadZone;
      this.config.plungerVelocityEnabled = this.velocityEnabled;

      this.connectionService.setConfig(this.config);

      // Trigger change detection to update warnings
      this.cdr.detectChanges();
    }
  }

  startCalibration(): void {
    this.calibrationMode = true;
    // Initialize min and max to current position
    this.plungerMinPosition = this.currentPlungerPosition;
    this.plungerMaxPosition = this.currentPlungerPosition;
  }

  finishCalibration(): void {
    // Average the current plunger position for 1 second
    let sum = 0;
    let count = 0;
    const interval = setInterval(() => {
      sum += this.currentPlungerPosition;
      count++;
    }, 10); // sample every 10ms

    setTimeout(() => {
      clearInterval(interval);
      this.plungerRestingPosition = Math.round(sum / count);
      this.calibrationMode = false;
      this.updateConfig();
      this.cdr.detectChanges();
    }, 1000);
  }

  // Check if quick release is disabled
  isQuickReleaseDisabled(): boolean {
    return this.PlungerQuickRelease === 0;
  }

  // Check if quick release is in the low range (1-25)
  isQuickReleaseLow(): boolean {
    return this.PlungerQuickRelease >= 1 && this.PlungerQuickRelease <= 25;
  }

  // Check plunger stability and calibration
  private checkPlungerStability(): void {
    const timeSinceLastMovement = Date.now() - this.lastSignificantMovementTime;
    const isStable = timeSinceLastMovement >= 5000; // 5 seconds

    if (isStable && !this.calibrationMode) {
      const distanceFromResting = Math.abs(this.currentPlungerPosition - this.plungerRestingPosition);
      this.showCalibrationWarning = distanceFromResting > 100;
    } else {
      this.showCalibrationWarning = false;
    }
  }

  // Check if calibration warning should be shown
  shouldShowCalibrationWarning(): boolean {
    return this.showCalibrationWarning;
  }

  // Check if calibration values are too close together
  areCalibrationValuesTooClose(): boolean {
    // Check if any two values are within 160 mV of each other
    const minToMax = Math.abs(this.plungerMaxPosition - this.plungerMinPosition);
    const minToResting = Math.abs(this.plungerRestingPosition - this.plungerMinPosition);
    const maxToResting = Math.abs(this.plungerMaxPosition - this.plungerRestingPosition);

    const isTooClose = minToMax <= 160 || minToResting <= 160 || maxToResting <= 160;


    return isTooClose;
  }

  // Check if average readings exceed recommended value
  isAverageReadingsTooHigh(): boolean {
    return this.averageReadings > 10;
  }

  // Check if the plunger launch button is also assigned to tilt, night mode, or IR trigger
  get launchButtonConflicts(): string[] {
    if (!this.config) {
      return [];
    }
    return getConflictMessagesForGroup(this.config, 'plunger');
  }
}
