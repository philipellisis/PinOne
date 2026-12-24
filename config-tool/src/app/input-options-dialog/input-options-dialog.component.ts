import { Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { BoardConfiguration, InputEvent, NO_INPUT } from '../shared/board-configuration';
import { ConnectionService } from '../shared/connection.service';
import { getNightModeButtonIndex } from '../shared/button-conflicts';
import { INPUT_EVENTS } from '../shared/input-events';
import { PHYSICAL_INPUT_COUNT, hasShiftButton } from '../shared/input-features';
import { KEY_MAPPINGS } from '../shared/key-mappings';

export interface InputOptionsDialogData {
  config: BoardConfiguration;
  input: number;        // 0-based
  name: string;
  profile: number;      // 0 = default
  profileLabel: string; // '' when there is only one profile
}

// Everything that can be set for one input. Changes go into the shared config right away,
// like the controls on the pages, and reach the board with "Save Config".
@Component({
  selector: 'app-input-options-dialog',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    MatSlideToggleModule
  ],
  templateUrl: './input-options-dialog.component.html',
  styleUrl: './input-options-dialog.component.scss'
})
export class InputOptionsDialogComponent {
  readonly keys = KEY_MAPPINGS;
  readonly gamepadButtons = Array.from({ length: 32 }, (_, i) => i + 1);
  readonly plungerEvents = INPUT_EVENTS.filter(e => e.group === 'plunger');
  readonly tiltEvents = INPUT_EVENTS.filter(e => e.group === 'tilt');
  readonly config: BoardConfiguration;
  readonly input: number;
  readonly isPhysical: boolean;

  constructor(
    private connectionService: ConnectionService,
    @Inject(MAT_DIALOG_DATA) public data: InputOptionsDialogData
  ) {
    this.config = data.config;
    this.input = data.input;
    this.isPhysical = data.input < PHYSICAL_INPUT_COUNT;
  }

  private changed(): void {
    this.connectionService.setConfig(this.config);
  }

  get button(): number { return this.config.buttonRemap[this.input]; }
  set button(value: number) {
    this.config.buttonRemap[this.input] = value;
    this.changed();
  }

  get key(): number { return this.config.profileKeys(this.data.profile)[this.input]; }
  set key(value: number) {
    this.config.profileKeys(this.data.profile)[this.input] = value;
    this.changed();
  }

  get debounce(): boolean { return this.config.buttonKeyDebounce[this.input] > 0; }
  set debounce(value: boolean) {
    this.config.buttonKeyDebounce[this.input] = value ? 1 : 0;
    this.changed();
  }

  get isShiftButton(): boolean { return this.config.shiftButton === this.input; }
  set isShiftButton(value: boolean) {
    this.config.shiftButton = value ? this.input : PHYSICAL_INPUT_COUNT;
    this.changed();
  }

  get shiftButtonNote(): string {
    if (this.isShiftButton) return 'Hold it to use the shifted action of the other inputs. It still sends its own button or key.';
    return hasShiftButton(this.config)
      ? `Input ${this.config.shiftButton + 1} is the shift button now. Turning this on moves it here.`
      : 'No shift button is set.';
  }

  get hasShiftedAction(): boolean { return this.config.shiftRemap[this.input] > 0; }
  set hasShiftedAction(value: boolean) {
    this.config.shiftRemap[this.input] = value ? this.button : 0;
    this.changed();
  }

  get shiftedButton(): number { return this.config.shiftRemap[this.input]; }
  set shiftedButton(value: number) {
    this.config.shiftRemap[this.input] = value;
    this.changed();
  }

  get shiftedKey(): number { return this.config.shiftKeys[this.data.profile][this.input]; }
  set shiftedKey(value: number) {
    this.config.shiftKeys[this.data.profile][this.input] = value;
    this.changed();
  }

  get shiftedActionNote(): string {
    return hasShiftButton(this.config) ? '' : 'This has no effect until an input is set as the shift button.';
  }

  hasEvent(event: InputEvent): boolean {
    return this.config.eventButtons[this.data.profile][event] === this.input;
  }

  // Each event presses one input, so turning it on here takes it from the one that had it
  setEvent(event: InputEvent, on: boolean): void {
    this.config.eventButtons[this.data.profile][event] = on ? this.input : NO_INPUT;
    this.changed();
  }

  eventOwner(event: InputEvent): string {
    const owner = this.config.eventButtons[this.data.profile][event];
    return owner < 32 && owner !== this.input ? `Now on input ${owner + 1}` : '';
  }

  // Night mode and button lock take over the input's own press
  get takenOverBy(): string {
    if (getNightModeButtonIndex(this.config) === this.input) return 'night mode';
    if (this.config.buttonLockButton < 64 && this.config.buttonLockButton % 32 === this.input) return 'the button lock';
    return '';
  }
}
