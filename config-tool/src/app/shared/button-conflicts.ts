import { BoardConfiguration } from './board-configuration';

export type FeatureGroup = 'tilt' | 'plunger' | 'nightMode' | 'ir' | 'buttonLock';

export interface FeatureButton {
  feature: string;
  group: FeatureGroup;
  button: number; // 0-based input index
}

export interface CrossFeatureConflict {
  button: number; // 0-based input index
  entries: FeatureButton[];
}

// Mirrors the raw-value parsing done in settings.component.ts. Returns the active
// night mode button index (0-31), or null when night mode is set to "Disabled".
export function getNightModeButtonIndex(config: BoardConfiguration): number | null {
  const raw = config.nightModeButton;
  const local = raw === 65 ? 33 : raw % 32;
  return local === 33 ? null : local;
}

// Returns the active IR trigger button index (0-31), or null when the IR output or
// the trigger button itself is set to "Disabled" (255).
export function getIrButtonIndex(config: BoardConfiguration): number | null {
  if (config.irOutputPin === 255 || config.irButton === 255) {
    return null;
  }
  return config.irButton;
}

// All buttons currently consumed by special features (tilt, plunger launch, night mode,
// IR trigger), gated on each feature actually being enabled.
export function getActiveFeatureButtons(config: BoardConfiguration): FeatureButton[] {
  const buttons: FeatureButton[] = [];

  if (config.enablePlunger) {
    buttons.push({ feature: 'Plunger Launch', group: 'plunger', button: config.plungerLaunchButton });
  }

  if (config.accelerometer && config.tiltButton === 23) {
    buttons.push({ feature: 'Accelerometer Tilt Up', group: 'tilt', button: config.tiltButtonUp });
    buttons.push({ feature: 'Accelerometer Tilt Down', group: 'tilt', button: config.tiltButtonDown });
    buttons.push({ feature: 'Accelerometer Tilt Left', group: 'tilt', button: config.tiltButtonLeft });
    buttons.push({ feature: 'Accelerometer Tilt Right', group: 'tilt', button: config.tiltButtonRight });
  }

  const nightModeIndex = getNightModeButtonIndex(config);
  if (nightModeIndex !== null) {
    buttons.push({ feature: 'Night Mode', group: 'nightMode', button: nightModeIndex });
  }

  if (config.buttonLockButton < 64) {
    buttons.push({ feature: 'Button Lock', group: 'buttonLock', button: config.buttonLockButton % 32 });
  }

  const irIndex = getIrButtonIndex(config);
  if (irIndex !== null) {
    buttons.push({ feature: 'IR Trigger', group: 'ir', button: irIndex });
  }

  return buttons;
}

// Buttons shared between two or more DIFFERENT feature groups. Tilt buttons sharing a
// button with each other is fine (all four can fire together), so those are excluded.
export function getCrossFeatureConflicts(config: BoardConfiguration): CrossFeatureConflict[] {
  const byButton = new Map<number, FeatureButton[]>();
  for (const entry of getActiveFeatureButtons(config)) {
    if (!byButton.has(entry.button)) {
      byButton.set(entry.button, []);
    }
    byButton.get(entry.button)!.push(entry);
  }

  const conflicts: CrossFeatureConflict[] = [];
  for (const [button, entries] of byButton) {
    const groups = new Set(entries.map(e => e.group));
    if (groups.size > 1) {
      conflicts.push({ button, entries });
    }
  }
  return conflicts.sort((a, b) => a.button - b.button);
}

// Cross-feature conflicts that involve a specific feature group, formatted for display.
export function getConflictMessagesForGroup(config: BoardConfiguration, group: FeatureGroup): string[] {
  return getCrossFeatureConflicts(config)
    .filter(c => c.entries.some(e => e.group === group))
    .map(c => `Button ${c.button + 1} is assigned to more than one feature (${c.entries.map(e => e.feature).join(', ')}) — only one will actually work.`);
}
