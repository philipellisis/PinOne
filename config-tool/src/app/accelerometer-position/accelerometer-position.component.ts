import { Component, Input } from '@angular/core';

// Mirrors Accelerometer::softLimit() on the firmware: linear up to the knee
// (a percentage of the axis max), then compressed with a tanh curve that
// approaches the max but never reaches it. The curve leaves the knee at
// SOFT_LIMIT_SLOPE times the linear slope, so the drop-off starts right at the
// knee; smaller values are more aggressive. Keep in sync with SOFT_LIMIT_SLOPE
// in the firmware's Accelerometer.cpp.
const SOFT_LIMIT_SLOPE = 0.3;

export function softLimit(value: number, limit: number, kneePercent: number): number {
  const knee = limit * (kneePercent / 100);
  const range = limit - knee;
  const magnitude = Math.abs(value);
  if (range <= 0 || magnitude <= knee) return value;
  const limited = knee + range * Math.tanh(SOFT_LIMIT_SLOPE * (magnitude - knee) / range);
  return value < 0 ? -limited : limited;
}

@Component({
  selector: 'app-accelerometer-position',
  templateUrl: './accelerometer-position.component.html',
  styleUrls: ['./accelerometer-position.component.scss']
})
export class AccelerometerPositionComponent {
  @Input() max: number = 100;      // Maximum value for the graph scale
  @Input() maxY: number = 150;
  @Input() deadZone: number = 10;  // Dead zone value
  @Input() tilt: number = 50;      // Tilt zone value
  @Input() tiltY: number = 70;
  @Input() x: number = 0;          // Accelerometer X position
  @Input() y: number = 0;          // Accelerometer Y position
  @Input() softLimitEnabled: boolean = false;
  @Input() softLimitKnee: number = 60;  // percent of max

  // Position after the soft limit, shown as a second cursor
  get softX(): number {
    return softLimit(this.x, this.max, this.softLimitKnee);
  }
  get softY(): number {
    return softLimit(this.y, this.maxY, this.softLimitKnee);
  }
  get kneeX(): number {
    return this.max * this.softLimitKnee / 100;
  }
  get kneeY(): number {
    return this.maxY * this.softLimitKnee / 100;
  }

  get outerMax(): number {
    return Math.max(this.max, this.maxY) * 1.2;
  }
  get crosshairSize(): number {
    return this.outerMax * 0.05;
  }
  get lineWidth(): number {
    return this.outerMax * 0.005;
  }
  constructor() {}

}
