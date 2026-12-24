import { InputEvent } from './board-configuration';

export interface InputEventInfo {
  event: InputEvent;
  group: 'plunger' | 'tilt';
  label: string;   // on the pills and the options dialog
  feature: string; // in the conflict messages of other pages
  description: string;
}

export const INPUT_EVENTS: InputEventInfo[] = [
  { event: InputEvent.PLUNGER_LAUNCH, group: 'plunger', label: 'Plunger Launch', feature: 'Plunger Launch',
    description: 'Pressed briefly when the plunger is pulled back and let go. Needs a Plunger Quick Release Delay above 0 on the Plunger page.' },
  { event: InputEvent.PLUNGER_MAX, group: 'plunger', label: 'Plunger Max', feature: 'Plunger Max',
    description: 'Held while the plunger is pulled all the way out.' },
  { event: InputEvent.PLUNGER_MIN, group: 'plunger', label: 'Plunger Min', feature: 'Plunger Min',
    description: 'Held while the plunger is pushed all the way in. Useful to launch the ball on tables without a plunger.' },
  { event: InputEvent.TILT_UP, group: 'tilt', label: 'Tilt Up', feature: 'Accelerometer Tilt Up',
    description: 'Pressed when a nudge goes past the tilt threshold upward.' },
  { event: InputEvent.TILT_DOWN, group: 'tilt', label: 'Tilt Down', feature: 'Accelerometer Tilt Down',
    description: 'Pressed when a nudge goes past the tilt threshold downward.' },
  { event: InputEvent.TILT_LEFT, group: 'tilt', label: 'Tilt Left', feature: 'Accelerometer Tilt Left',
    description: 'Pressed when a nudge goes past the tilt threshold to the left.' },
  { event: InputEvent.TILT_RIGHT, group: 'tilt', label: 'Tilt Right', feature: 'Accelerometer Tilt Right',
    description: 'Pressed when a nudge goes past the tilt threshold to the right.' },
];
