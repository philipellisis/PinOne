import { Component, OnInit, OnDestroy } from '@angular/core';
import { ComPortData, ConnectionService, MessageType } from '../shared/connection.service';
import { Subscription } from 'rxjs';
import { ADMIN } from '../shared/models';
import { ChangeDetectorRef } from '@angular/core';
import { BoardConfiguration } from '../shared/board-configuration';
import { MatDialog } from '@angular/material/dialog';
import { NameEditDialogComponent } from '../name-edit-dialog/name-edit-dialog.component';
declare const window: any; 
@Component({
  selector: 'app-outputs',
  templateUrl: './outputs.component.html',
  styleUrls: ['./outputs.component.scss']
})
export class OutputsComponent implements OnInit, OnDestroy {
  outputs: OutputData[] = [];
  config: BoardConfiguration | null = null;
  private configSubscription: Subscription | null = null;
  private comPortDataSubscription: Subscription | null = null;
  comPortData: ComPortData | null = null;
  masterSliderValue: number = 0; // Added property
  masterOutputState: string = 'Output 1 Off';
  previousOutputIndex: number | null = null;
  nightModeActive: boolean = false;

  constructor(
    private connectionService: ConnectionService,
    private cdr: ChangeDetectorRef,
    private dialog: MatDialog
  ) {}

  ngOnInit(): void {
    window.electronAPI.enableAdmin(ADMIN.OUTPUTS);

    // Initialize outputs array with default values for all 63 outputs
    for (let i = 0; i < 63; i++) {
      this.outputs.push({
        sliderValue: 128,
        toggleState: false,
        toySpecialOption: 0,
        turnOffState: 0,
        maxOutputState: 0,
        maxOutputTime: 0
      });
    }

    this.configSubscription = this.connectionService.config$.subscribe(config => {
      this.config = config;
      console.log('Received config:', this.config);
      // Update outputs array with data from config
      if (this.config) {
        for (let i = 0; i < 63; i++) {
          this.outputs[i].toySpecialOption = this.config.toySpecialOption[i];
          this.outputs[i].turnOffState = this.config.turnOffState[i];
          this.outputs[i].maxOutputState = this.config.maxOutputState[i];
          this.outputs[i].maxOutputTime = this.config.maxOutputTime[i];
        }
        this.cdr.detectChanges();
      }
    });

    this.comPortDataSubscription = this.connectionService.comPortData$.subscribe(data => {
      this.comPortData = data;
      if (this.comPortData && this.comPortData.outputs && this.comPortData.type == MessageType.OUTPUTS) {
        // Update outputs array with data from comPortData
        for (let i = 0; i < this.comPortData.outputs.length && i < 63; i++) {
          this.outputs[i].sliderValue = this.comPortData.outputs[i];
          if (this.comPortData.outputs[i] > 0) {
            this.outputs[i].toggleState = true;
          } else {
            this.outputs[i].toggleState = false;
          }
          // Update toggleState if available in comPortData
          // this.outputs[i].toggleState = this.comPortData.outputs[i].toggleState;
        }

        // Read night mode state from the 64th element (index 63)
        if (this.comPortData.outputs.length > 63) {
          this.nightModeActive = this.comPortData.outputs[63] === 1;
        }
      }
      if (this.comPortData && this.comPortData.type == MessageType.RESPONSE && this.comPortData.message == 'S') {
        console.log('Config received by board');
        window.electronAPI.enableAdmin(ADMIN.OUTPUTS);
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


  onMasterSliderChange(value: number): void {
    const outputIndex = Math.floor(value / 2); // Determine which output to modify
    const isOff = value % 2 === 0; // Determine whether to turn it on or off

    // Validate outputIndex
    if (outputIndex >= 0 && outputIndex < this.outputs.length) {
      // Turn off the previous output if different
      if (this.previousOutputIndex !== null && this.previousOutputIndex !== outputIndex) {
        window.electronAPI.setOutputValue(this.previousOutputIndex, 0);
      }

      // Update the current output's state
      console.log('Setting output', outputIndex, 'to', isOff ? 'off' : 'on');
      this.masterOutputState = isOff ? `Output ${outputIndex + 1} Off` : `Output ${outputIndex + 1} On`;
      //this.outputs[outputIndex].sliderValue = isOn ? 255 : 0;
      window.electronAPI.setOutputValue(outputIndex, isOff ? 0 : 255);

      // Store the current output index
      this.previousOutputIndex = outputIndex;

      // Update the UI
      this.cdr.detectChanges();
    }
  }

  onToySpecialOptionChange(index: number, value: number) {
    console.log('Toy special option changed:', value);
    console.log('current special option:', this.outputs[index].toySpecialOption);
    this.outputs[index].toySpecialOption = value;
    if (this.config) {
      this.config.toySpecialOption[index] = value;
      this.connectionService.setConfig(this.config);
    }
  }

  onTurnOffStateChange(index: number, value: number) {
    this.outputs[index].turnOffState = value;
    if (this.config) {
      this.config.turnOffState[index] = value;
      this.connectionService.setConfig(this.config);
    }
  }

  onMaxOutputStateChange(index: number, value: number) {
    this.outputs[index].maxOutputState = value;
    if (this.config) {
      this.config.maxOutputState[index] = value;
      this.connectionService.setConfig(this.config);
    }
  }

  onMaxOutputTimeChange(index: number, value: number) {
    this.outputs[index].maxOutputTime = value;
    if (this.config) {
      this.config.maxOutputTime[index] = value;
      this.connectionService.setConfig(this.config);
    }
  }

  // Expected I2C addresses for each expansion board, matching Outputs.cpp on the firmware
  private readonly BUTTON_BOARD_ADDRESS = 0x40;
  private readonly EXPANSION_BOARD_1_ADDRESS = 0x41;
  private readonly EXPANSION_BOARD_2_ADDRESS = 0x42;

  private getBoardConnectionStatus(state: number, expectedAddress: number): BoardConnectionStatus {
    if (state === 0) {
      return { text: 'Not Connected', icon: 'link_off', statusClass: 'status-disconnected' };
    }
    if (state === expectedAddress) {
      return { text: 'Connected', icon: 'link', statusClass: 'status-connected' };
    }
    return { text: `Unexpected address found (${state})`, icon: 'error', statusClass: 'status-error' };
  }

  get buttonBoardStatus(): BoardConnectionStatus | null {
    if (!this.config) {
      return null;
    }
    return this.getBoardConnectionStatus(this.config.expansionBoard1State, this.BUTTON_BOARD_ADDRESS);
  }

  get expansionBoard1Status(): BoardConnectionStatus | null {
    if (!this.config) {
      return null;
    }
    return this.getBoardConnectionStatus(this.config.expansionBoard2State, this.EXPANSION_BOARD_1_ADDRESS);
  }

  get expansionBoard2Status(): BoardConnectionStatus | null {
    if (!this.config) {
      return null;
    }
    return this.getBoardConnectionStatus(this.config.expansionBoard3State, this.EXPANSION_BOARD_2_ADDRESS);
  }

  getOutputName(index: number): string {
    if (this.config && this.config.outputNames && this.config.outputNames[index]) {
      return this.config.outputNames[index];
    }
    return 'Output';
  }

  onEditOutputName(index: number): void {
    const dialogRef = this.dialog.open(NameEditDialogComponent, {
      width: '400px',
      data: {
        title: `Edit Output ${index + 1} Name`,
        currentName: this.getOutputName(index)
      }
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result && this.config) {
        this.config.outputNames[index] = result;
        this.connectionService.setConfig(this.config);
        this.cdr.detectChanges();
      }
    });
  }
}

interface OutputData {
  sliderValue: number;
  toggleState: boolean;
  toySpecialOption: number;
  turnOffState: number;
  maxOutputState: number;
  maxOutputTime: number;
}

interface BoardConnectionStatus {
  text: string;
  icon: string;
  statusClass: string;
}
