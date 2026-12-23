import { BoardConfiguration } from './board-configuration';

export interface AxisOption {
  value: number;
  label: string;
}

// Gamepad axis choices, in the numbering the firmware uses (Config::usb*Axis / ble*Axis).
export const USB_AXIS_OPTIONS: AxisOption[] = [
  { value: 0, label: 'X' },
  { value: 1, label: 'Y' },
  { value: 2, label: 'Z' },
  { value: 3, label: 'Rx' },
  { value: 4, label: 'Ry' },
];

export const BLE_AXIS_OPTIONS: AxisOption[] = [
  { value: 0, label: 'Left Stick X' },
  { value: 1, label: 'Left Stick Y' },
  { value: 2, label: 'Right Stick X' },
  { value: 3, label: 'Right Stick Y' },
];

export interface AxisAssignment {
  signal: string;
  axis: number;
}

// Formats a message for every axis that more than one signal is assigned to.
function describeConflicts(assignments: AxisAssignment[], options: AxisOption[]): string[] {
  const bySignalAxis = new Map<number, string[]>();
  for (const { signal, axis } of assignments) {
    if (!bySignalAxis.has(axis)) {
      bySignalAxis.set(axis, []);
    }
    bySignalAxis.get(axis)!.push(signal);
  }

  const messages: string[] = [];
  for (const [axis, signals] of bySignalAxis) {
    if (signals.length > 1) {
      const label = options.find(o => o.value === axis)?.label ?? `axis ${axis}`;
      messages.push(`${signals.join(' and ')} are all assigned to ${label}. Each one needs its own axis or only one of them will work.`);
    }
  }
  return messages;
}

// The USB velocity axes only count while velocity input is enabled.
export function getUsbAxisAssignments(config: BoardConfiguration): AxisAssignment[] {
  const assignments: AxisAssignment[] = [
    { signal: 'Nudge Left/Right', axis: config.usbNudgeXAxis },
    { signal: 'Nudge Up/Down', axis: config.usbNudgeYAxis },
    { signal: 'Plunger', axis: config.usbPlungerAxis },
  ];
  if (config.accelerometerVelocityEnabled) {
    assignments.push({ signal: 'Velocity Left/Right', axis: config.usbVelocityXAxis });
    assignments.push({ signal: 'Velocity Up/Down', axis: config.usbVelocityYAxis });
  }
  return assignments;
}

export function getBleAxisAssignments(config: BoardConfiguration): AxisAssignment[] {
  return [
    { signal: 'Nudge Left/Right', axis: config.bleNudgeXAxis },
    { signal: 'Nudge Up/Down', axis: config.bleNudgeYAxis },
    { signal: 'Plunger', axis: config.blePlungerAxis },
  ];
}

export function getUsbAxisConflicts(config: BoardConfiguration): string[] {
  return describeConflicts(getUsbAxisAssignments(config), USB_AXIS_OPTIONS);
}

export function getBleAxisConflicts(config: BoardConfiguration): string[] {
  return describeConflicts(getBleAxisAssignments(config), BLE_AXIS_OPTIONS);
}
