import { Component, Input, Output, EventEmitter } from '@angular/core';
import { InputPill } from '../shared/input-features';

@Component({
  selector: 'app-input-control',
  templateUrl: './input-control.component.html',
  styleUrls: ['./input-control.component.scss']
})
export class InputControlComponent {
  @Input() buttonNumber: number = 0;
  @Input() buttonEnabled: boolean = false;
  @Input() buttonLabel: string = "";
  @Input() pills: InputPill[] = [];
  @Output() labelEdit = new EventEmitter<void>();
  @Output() openOptions = new EventEmitter<void>();
}
