import { Component, Input, Output, EventEmitter, OnInit, OnDestroy } from '@angular/core';
import { Subject, Subscription } from 'rxjs';
import { debounceTime } from 'rxjs/operators';
declare const window: any; 
@Component({
  selector: 'app-output-control',
  templateUrl: './output-control.component.html',
  styleUrls: ['./output-control.component.scss']
})
export class OutputControlComponent implements OnInit, OnDestroy {

  // Input for output number to set the label
  @Input() outputNumber: number = 1;
  @Input() label: string = 'Output';

  // Output event for label edit
  @Output() labelEdit = new EventEmitter<void>();

  // Subjects to handle incoming values with debounce
  private sliderValueSubject = new Subject<number>();
  private toggleStateSubject = new Subject<boolean>();

  // Internal variables for slider and toggle
  _sliderValue: number = 0;
  _toggleState: boolean = false;
  _sliderValueMax: number = 255;
  _sliderValueDimmed: number = 0;
  _sliderValueTime: number = 0;

  // Output events for changes
  @Output() sliderValueChange = new EventEmitter<number>();
  @Output() toggleStateChange = new EventEmitter<boolean>();


  @Input() toySpecialOption: number = 0;
  @Output() toySpecialOptionChange = new EventEmitter<number>();

  @Input() turnOffState: number = 0;
  @Output() turnOffStateChange = new EventEmitter<number>();

  @Input() maxOutputState: number = 0;
  @Output() maxOutputStateChange = new EventEmitter<number>();

  @Input() maxOutputTime: number = 0;
  @Output() maxOutputTimeChange = new EventEmitter<number>();
  // Subscriptions (initialized with definite assignment assertion)
  private sliderValueSub!: Subscription;
  private toggleStateSub!: Subscription;

  // Flag to prevent conflicts during user interaction
  private userInteracting: boolean = false;
  private interactionTimeout: NodeJS.Timeout | null = null;

  // Inputs with setters to handle updates from parent
  @Input() set sliderValue(value: number) {
    this.sliderValueSubject.next(value);
  }

  @Input() set toggleState(value: boolean) {
    this.toggleStateSubject.next(value);
  }

  constructor() { }

  ngOnInit(): void {
    // Handle slider value updates with debounce
    this.sliderValueSub = this.sliderValueSubject.pipe(
      debounceTime(300)
    ).subscribe(value => {
      if (!this.userInteracting) {
        this._sliderValue = value;
      }
    });

    // Handle toggle state updates with debounce
    this.toggleStateSub = this.toggleStateSubject.pipe(
      debounceTime(300)
    ).subscribe(value => {
      if (!this.userInteracting) {
        this._toggleState = value;
      }
    });
  }

  ngOnDestroy(): void {
    // Clean up subscriptions
    this.sliderValueSub.unsubscribe();
    this.toggleStateSub.unsubscribe();
  }

  // Called when slider value changes
  onSliderChange(value: number) {
    this.startUserInteraction();
    this._sliderValue = value;
    if (value > 0) {
      this._toggleState = true;
    } else { 
      this._toggleState = false;
    }
    this.sliderValueChange.emit(value);
    // Call function to adjust value on connected device
    this.adjustDeviceValue();
  }

  // toySpecialOption is a packed byte: bits 0-2 are the output type
  // (Normal/Noisy/Light Show/Shared), bit 3 is 0 = PWM/dimmable, 1 = on/off
  // only. See Config.h for the bit layout.
  private readonly PWM_DISABLED_BIT = 0x08;

  get outputType(): number {
    return this.toySpecialOption & 0x07;
  }

  get isPwmEnabled(): boolean {
    return (this.toySpecialOption & this.PWM_DISABLED_BIT) === 0;
  }

  // Sliders that only make sense for a dimmable output are hidden when PWM is off
  get outputSliderDisabled(): boolean {
    return !this.isPwmEnabled;
  }

  onToySpecialOptionChange(event: any) {
    const type = <number>event.value;
    this.toySpecialOption = (this.toySpecialOption & ~0x07) | (type & 0x07);
    this.toySpecialOptionChange.emit(this.toySpecialOption);
  }

  onPwmEnabledChange(checked: boolean) {
    if (checked) {
      this.toySpecialOption &= ~this.PWM_DISABLED_BIT;
    } else {
      this.toySpecialOption |= this.PWM_DISABLED_BIT;
    }
    this.toySpecialOptionChange.emit(this.toySpecialOption);
  }

  onSliderMaxChange(value: number) {
    this.maxOutputState = value;
    this.maxOutputStateChange.emit(value);
  }

  onSliderDimChange(value: number) {
    this.turnOffState = value;
    this.turnOffStateChange.emit(value);
  }
  onSliderTimeChange(value: number) {
    this.maxOutputTime = value;
    this.maxOutputTimeChange.emit(value);
  }

  // Called when toggle state changes
  onToggleChange(event: boolean) {
    const value = event;
    this.startUserInteraction();
    this._toggleState = value;
    console.log(event);
    if (event) {
      this._sliderValue = 255;
    } else {
      this._sliderValue = 0;
    }
    this.toggleStateChange.emit(value);
    // Call function to adjust value on connected device
    this.adjustDeviceValue();
  }

  // Starts the user interaction flag to prevent conflicts
  private startUserInteraction() {
    this.userInteracting = true;
    if (this.interactionTimeout) {
      clearTimeout(this.interactionTimeout);
    }
    // Reset the flag after a delay to allow device update
    this.interactionTimeout = setTimeout(() => {
      this.userInteracting = false;
    }, 500);
  }

  // Function to adjust the connected device value
  private adjustDeviceValue() {
    window.electronAPI.setOutputValue(this.outputNumber - 1, this._sliderValue);
    // Implement the logic to adjust the connected device here
  }

  formatTime(value: number): string {
    if (value < 10) {
      return '0.' + value + 's';
    } else {
      return Math.round(value/10) + 's';
    }

  }

  onEditLabel() {
    this.labelEdit.emit();
  }

  // Check if this output is a PWM output (outputs 1-10)
  isPWMOutput(): boolean {
    return this.outputNumber >= 1 && this.outputNumber <= 10;
  }

  // Check if max value warning should be shown
  shouldShowLifeExtenderWarning(): boolean {
    return this.isPWMOutput() && this.maxOutputState < 255 && this.maxOutputState > 0;
  }

  // Check if zero value warning should be shown
  shouldShowZeroValueWarning(): boolean {
    return this.maxOutputState === 0;
  }
}
