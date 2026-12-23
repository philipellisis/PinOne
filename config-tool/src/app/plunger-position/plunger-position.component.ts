import { Component, Input, OnChanges } from '@angular/core';

@Component({
  selector: 'app-plunger-position',
  templateUrl: './plunger-position.component.html',
  styleUrls: ['./plunger-position.component.scss']
})
export class PlungerPositionComponent implements OnChanges {

  // Full-scale ADC range in millivolts
  readonly fullScale = 3300;

  @Input() plungerPosition: number = 0; // Value from 0 to 3300 (mV)
  @Input() minPosition: number = 0;
  @Input() maxPosition: number = 3300;
  @Input() restingPosition: number = 1650;
  @Input() restingDeadZone: number = 161;

  fillPercentage: number = 0;
  minMarkerPosition: number = 0;
  maxMarkerPosition: number = 0;
  restingMarkerPosition: number = 0;
  deadZoneLeft: number = 0;
  deadZoneWidth: number = 0;

  ngOnChanges() {
    const range = this.fullScale;
    if (range > 0) {
      this.fillPercentage = ((this.plungerPosition) / range) * 100;
      this.fillPercentage = Math.max(0, Math.min(100, this.fillPercentage));
      this.minMarkerPosition = ((this.minPosition) / range) * 100;
      this.maxMarkerPosition = ((this.maxPosition) / range) * 100;
      this.restingMarkerPosition = ((this.restingPosition) / range) * 100;
      this.deadZoneLeft = Math.max(0, ((this.restingPosition - this.restingDeadZone) / range) * 100);
      this.deadZoneWidth = (this.restingDeadZone * 2 / range) * 100;
    } else {
      this.fillPercentage = 0;
      this.minMarkerPosition = 0;
      this.maxMarkerPosition = 0;
      this.restingMarkerPosition = 0;
      this.deadZoneLeft = 0;
      this.deadZoneWidth = 0;
    }
  }
}
