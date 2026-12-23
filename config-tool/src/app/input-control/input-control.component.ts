import { Component, Input, Output, EventEmitter, OnInit } from '@angular/core';
import { MatSelectChange } from '@angular/material/select';

@Component({
  selector: 'app-input-control',
  templateUrl: './input-control.component.html',
  styleUrls: ['./input-control.component.scss']
})
export class InputControlComponent implements OnInit {
  @Input() buttonNumber: number = 0;
  @Input() buttonEnabled: boolean = false;
  @Input() keyboardMapping: number = 0;
  @Output() keyboardMappingChange = new EventEmitter<number>();

  @Input() remapButton: number = 0;
  @Output() remapButtonChange = new EventEmitter<number>();

  @Input() buttonLabel: string = "";
  @Output() labelEdit = new EventEmitter<void>();

  @Input() debounce: boolean = false;
  @Output() debounceChange = new EventEmitter<boolean>();

  remapButtons: number[] = Array.from({ length: 32 }, (_, i) => i + 1);
  keyMappings: Array<{ code: number, name: string }> = [
    { code: 87, name: "Add" },
    { code: 4, name: "A" },
    { code: 5, name: "B" },
    { code: 6, name: "C" },
    { code: 57, name: "CAPS LOCK" },
    { code: 99, name: "Decimal" },
    { code: 76, name: "DEL" },
    { code: 84, name: "Divide" },
    { code: 81, name: "DOWN ARROW" },
    { code: 7, name: "D" },
    { code: 77, name: "END" },
    { code: 40, name: "enter" },
    { code: 41, name: "ESC" },
    { code: 8, name: "E" },
    { code: 58, name: "F1" },
    { code: 59, name: "F2" },
    { code: 60, name: "F3" },
    { code: 61, name: "F4" },
    { code: 62, name: "F5" },
    { code: 63, name: "F6" },
    { code: 64, name: "F7" },
    { code: 65, name: "F8" },
    { code: 66, name: "F9" },
    { code: 67, name: "F10" },
    { code: 68, name: "F11" },
    { code: 69, name: "F12" },
    { code: 104, name: "F13" },
    { code: 105, name: "F14" },
    { code: 106, name: "F15" },
    { code: 107, name: "F16" },
    { code: 108, name: "F17" },
    { code: 109, name: "F18" },
    { code: 110, name: "F19" },
    { code: 111, name: "F20" },
    { code: 112, name: "F21" },
    { code: 113, name: "F22" },
    { code: 114, name: "F23" },
    { code: 115, name: "F24" },
    { code: 9, name: "F" },
    { code: 10, name: "G" },
    { code: 11, name: "H" },
    { code: 74, name: "HOME" },
    { code: 73, name: "INS" },
    { code: 12, name: "I" },
    { code: 13, name: "J" },
    { code: 14, name: "K" },
    { code: 15, name: "L" },
    { code: 224, name: "Left CONTROL" },
    { code: 226, name: "Left ALT" },
    { code: 225, name: "Left SHIFT" },
    { code: 227, name: "Left Windows" },
    { code: 80, name: "LEFT ARROW" },
    { code: 16, name: "M" },
    { code: 252, name: "Mute" },
    { code: 85, name: "Multiply" },
    { code: 17, name: "N" },
    { code: 39, name: "0" },
    { code: 98, name: "Numeric keypad 0" },
    { code: 89, name: "Numeric keypad 1" },
    { code: 90, name: "Numeric keypad 2" },
    { code: 91, name: "Numeric keypad 3" },
    { code: 92, name: "Numeric keypad 4" },
    { code: 93, name: "Numeric keypad 5" },
    { code: 94, name: "Numeric keypad 6" },
    { code: 95, name: "Numeric keypad 7" },
    { code: 96, name: "Numeric keypad 8" },
    { code: 97, name: "Numeric keypad 9" },
    { code: 83, name: "NUM LOCK" },
    { code: 30, name: "1" },
    { code: 31, name: "2" },
    { code: 32, name: "3" },
    { code: 33, name: "4" },
    { code: 34, name: "5" },
    { code: 35, name: "6" },
    { code: 36, name: "7" },
    { code: 37, name: "8" },
    { code: 38, name: "9" },
    { code: 18, name: "O" },
    { code: 19, name: "P" },
    { code: 72, name: "PAUSE" },
    { code: 78, name: "PAGE DOWN" },
    { code: 75, name: "PAGE UP" },
    { code: 70, name: "PRINT SCREEN" },
    { code: 20, name: "Q" },
    { code: 21, name: "R" },
    { code: 231, name: "Right Windows" },
    { code: 230, name: "Right ALT" },
    { code: 228, name: "Right CONTROL" },
    { code: 229, name: "Right SHIFT" },
    { code: 79, name: "RIGHT ARROW" },
    { code: 22, name: "S" },
    { code: 71, name: "SCROLL LOCK" },
    { code: 86, name: "Subtract" },
    { code: 44, name: "SPACEBAR" },
    { code: 23, name: "T" },
    { code: 43, name: "tab" },
    { code: 24, name: "U" },
    { code: 82, name: "UP ARROW" },
    { code: 255, name: "Unknown" },
    { code: 253, name: "Volume Down" },
    { code: 254, name: "Volume Up" },
    { code: 25, name: "V" },
    { code: 26, name: "W" },
    { code: 27, name: "X" },
    { code: 28, name: "Y" },
    { code: 29, name: "Z" },
    { code: 45, name: "-" },
    { code: 46, name: "=" },
    { code: 54, name: "," },
    { code: 55, name: "." },
    { code: 56, name: "/" },
    { code: 47, name: "[" },
    { code: 48, name: "]" },
    { code: 49, name: "\\" },
    { code: 51, name: ";" },
    { code: 52, name: "'" },
    { code: 53, name: "`" },
    { code: 42, name: "backspace" },
    { code: 0, name: "None" }
  ];

  constructor() { }

  ngOnInit(): void {
    // Sort the keyMappings alphabetically by name
    this.keyMappings.sort((a, b) => (a.code > b.code) ? 1 : -1);
  }

  onDebounceChange(event: any): void {
    const checked = <boolean>event;
    this.debounceChange.emit(checked);
  }

  onKeyboardMappingChange(event: MatSelectChange): void {
    const value = <number>event.value;
    this.keyboardMappingChange.emit(value);
  }

  onRemapButtonChange(event: MatSelectChange): void {
    const value = <number>event.value;
    this.remapButtonChange.emit(value);
  }

  onEditLabel(): void {
    this.labelEdit.emit();
  }
}
