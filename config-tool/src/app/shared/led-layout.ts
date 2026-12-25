// The addressable LED setup of a cabinet: what is connected to the board's strip outputs,
// how it is written to DOF's Cabinet.xml, and the test patterns. The LED numbering and the
// colors follow DOF's LedStrip toy, so what the test shows is what DOF will do.

export const STRIP_COUNT = 10;           // firmware Pins.h, NUM_LED_STRIPS
export const STRIP_PINS = [1, 2, 33, 34, 35, 36, 37, 3, 26, 46]; // firmware Pins.h, LED_STRIP_PINS
export const MAX_LEDS_PER_STRIP = 600;   // firmware LedStrips.h
export const CONTROLLER_NAME = 'PinOne LED Strips';
export const DEFAULT_INI_NUMBER = 30;    // DOF reserves 30-39 for LED strip controllers
const COLUMNS_PER_TOY = 3;               // an RGB toy takes three columns of the ini file
const BRIGHTNESS_GAMMA = 2.2;            // DOF's default BrightnessGammaCorrection

export type LedToyType = 'strip' | 'panel' | 'ring';

export const COLOR_ORDERS = ['RGB', 'RBG', 'GRB', 'GBR', 'BRG', 'BGR'] as const;
export type ColorOrder = typeof COLOR_ORDERS[number];

// DOF's LedStripArrangementEnum
export const PANEL_ARRANGEMENTS = [
  'LeftRightTopDown', 'LeftRightBottomUp', 'RightLeftTopDown', 'RightLeftBottomUp',
  'TopDownLeftRight', 'TopDownRightLeft', 'BottomUpLeftRight', 'BottomUpRightLeft',
  'LeftRightAlternateTopDown', 'LeftRightAlternateBottomUp',
  'RightLeftAlternateTopDown', 'RightLeftAlternateBottomUp',
  'TopDownAlternateLeftRight', 'TopDownAlternateRightLeft',
  'BottomUpAlternateLeftRight', 'BottomUpAlternateRightLeft',
] as const;
export type Arrangement = typeof PANEL_ARRANGEMENTS[number];

export interface LedToy {
  name: string;
  type: LedToyType;
  output: number;           // strip output on the board, 1-10
  // A strip is one LED wide or one LED high, a ring is one LED high
  width: number;
  height: number;
  arrangement: Arrangement;
  colorOrder: ColorOrder;
  brightness: number;       // percent
  column: number;           // first column in the ini file ("port" in the DOF config tool)
}

export interface LedLayout {
  version: 1;
  iniNumber: number;
  comPort: string;          // '' = the port of the connected board
  toys: LedToy[];           // toys on the same output are chained in this order
}

export function emptyLayout(): LedLayout {
  return { version: 1, iniNumber: DEFAULT_INI_NUMBER, comPort: '', toys: [] };
}

const isInt = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

// A layout read from a file, or null when it isn't one
export function parseLayout(value: any): LedLayout | null {
  if (!value || value.version !== 1 || !Array.isArray(value.toys)) return null;
  const toys = value.toys.filter((toy: any) =>
    toy && typeof toy.name === 'string' && ['strip', 'panel', 'ring'].includes(toy.type)
    && PANEL_ARRANGEMENTS.includes(toy.arrangement) && COLOR_ORDERS.includes(toy.colorOrder)
    && ['output', 'width', 'height', 'brightness', 'column'].every((key) => typeof toy[key] === 'number' || toy[key] === null));
  return {
    version: 1,
    iniNumber: isInt(value.iniNumber, 1, 999) ? value.iniNumber : DEFAULT_INI_NUMBER,
    comPort: typeof value.comPort === 'string' ? value.comPort : '',
    toys,
  };
}

export function ledCount(toy: LedToy): number {
  return toy.width * toy.height;
}

export function newToy(layout: LedLayout, type: LedToyType): LedToy {
  const label = { strip: 'Strip', panel: 'Panel', ring: 'Ring' }[type];
  let number = 1;
  while (layout.toys.some((toy) => toy.name === `${label} ${number}`)) number++;
  let output = 1;
  while (output < STRIP_COUNT && layout.toys.some((toy) => toy.output === output)) output++;
  const column = layout.toys.reduce((next, toy) => Math.max(next, toy.column + COLUMNS_PER_TOY), 1);
  const size = { strip: [1, 60], panel: [32, 8], ring: [24, 1] }[type];
  return {
    name: `${label} ${number}`, type, output, column,
    width: size[0], height: size[1],
    arrangement: type === 'strip' ? 'TopDownLeftRight' : type === 'panel' ? 'TopDownAlternateLeftRight' : 'LeftRightTopDown',
    colorOrder: 'GRB', brightness: 100,
  };
}

// LEDs on every output, outputs 1 to 10
export function stripLengths(layout: LedLayout): number[] {
  const lengths = new Array<number>(STRIP_COUNT).fill(0);
  for (const toy of layout.toys) lengths[toy.output - 1] += ledCount(toy);
  return lengths;
}

// Where a toy starts on its own output, from 0
export function offsetOnOutput(layout: LedLayout, toy: LedToy): number {
  let offset = 0;
  for (const other of layout.toys) {
    if (other === toy) break;
    if (other.output === toy.output) offset += ledCount(other);
  }
  return offset;
}

// DOF numbers the LEDs through all outputs, from 1, without gaps for unused ones
export function firstLedNumber(layout: LedLayout, toy: LedToy): number {
  const before = stripLengths(layout).slice(0, toy.output - 1).reduce((sum, n) => sum + n, 0);
  return 1 + before + offsetOnOutput(layout, toy);
}

export function layoutErrors(layout: LedLayout): string[] {
  const errors: string[] = [];
  const names = new Set<string>();
  for (const toy of layout.toys) {
    const name = toy.name.trim();
    if (!name) {
      errors.push('Every item needs a name.');
    } else if (names.has(name.toLowerCase())) {
      errors.push(`The name "${name}" is used more than once.`);
    }
    names.add(name.toLowerCase());
    if (!isInt(toy.output, 1, STRIP_COUNT)) errors.push(`"${name}": choose an output from 1 to ${STRIP_COUNT}.`);
    if (!isInt(toy.width, 1, MAX_LEDS_PER_STRIP) || !isInt(toy.height, 1, MAX_LEDS_PER_STRIP)) {
      errors.push(`"${name}": enter a whole number of LEDs, 1 or more.`);
    }
    if (!isInt(toy.brightness, 0, 100)) errors.push(`"${name}": brightness has to be 0 to 100%.`);
    if (!isInt(toy.column, 1, 999)) errors.push(`"${name}": enter the DOF port number, 1 or more.`);
  }
  if (!isInt(layout.iniNumber, 1, 999)) errors.push('Enter the number of the DOF ini file, normally 30.');
  if (errors.length) return errors;

  stripLengths(layout).forEach((leds, i) => {
    if (leds > MAX_LEDS_PER_STRIP) {
      errors.push(`Output ${i + 1} has ${leds} LEDs. The most it can drive is ${MAX_LEDS_PER_STRIP}.`);
    }
  });
  const sorted = [...layout.toys].sort((a, b) => a.column - b.column);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].column - sorted[i - 1].column < COLUMNS_PER_TOY) {
      errors.push(`"${sorted[i - 1].name}" and "${sorted[i].name}" overlap: every item uses 3 DOF ports.`);
    }
  }
  return errors;
}

// Position of an LED in the data, from 0. Same as LedStrip.BuildMappingTables() in DOF.
export function ledIndex(toy: LedToy, x: number, y: number): number {
  const w = toy.width;
  const h = toy.height;
  const right = w - 1 - x;
  const up = h - 1 - y;
  const odd = (n: number) => (n & 1) === 1;
  switch (toy.arrangement) {
    case 'LeftRightTopDown': return y * w + x;
    case 'LeftRightBottomUp': return up * w + x;
    case 'RightLeftTopDown': return y * w + right;
    case 'RightLeftBottomUp': return up * w + right;
    case 'TopDownLeftRight': return x * h + y;
    case 'TopDownRightLeft': return right * h + y;
    case 'BottomUpLeftRight': return x * h + up;
    case 'BottomUpRightLeft': return right * h + up;
    case 'LeftRightAlternateTopDown': return w * y + (odd(y) ? right : x);
    case 'LeftRightAlternateBottomUp': return w * up + (odd(up) ? right : x);
    case 'RightLeftAlternateTopDown': return w * y + (odd(y) ? x : right);
    case 'RightLeftAlternateBottomUp': return w * up + (odd(up) ? x : right);
    case 'TopDownAlternateLeftRight': return h * x + (odd(x) ? up : y);
    // DOF looks at x here, not at the distance from the right
    case 'TopDownAlternateRightLeft': return h * right + (odd(x) ? y : up);
    case 'BottomUpAlternateLeftRight': return h * x + (odd(x) ? y : up);
    case 'BottomUpAlternateRightLeft': return h * right + (odd(x) ? up : y);
  }
}

// ---- test patterns ----

export type Rgb = readonly [number, number, number];

export const TEST_PATTERNS = [
  { id: 'orientation', label: 'Orientation', hint: 'Top left is red, top right is green, bottom left is blue. If a corner is in the wrong place, change the wiring order. If the colors themselves are wrong, change the color order.' },
  { id: 'columns', label: 'Sweep left to right', hint: 'A white line moves from left to right (along the ring for a ring).' },
  { id: 'rows', label: 'Sweep top to bottom', hint: 'A white line moves from top to bottom.' },
  { id: 'chain', label: 'Follow the wiring', hint: 'A white dot follows the wire from the first LED to the last. Use it to check the number of LEDs.' },
  { id: 'colors', label: 'Red, green, blue', hint: 'Everything lights up red, then green, then blue. If the colors come in another order, change the color order.' },
  { id: 'rainbow', label: 'Rainbow', hint: 'Moving colors on everything, to check for flicker and bad connections.' },
] as const;
export type TestPattern = typeof TEST_PATTERNS[number]['id'];

const BLACK: Rgb = [0, 0, 0];
const DIM: Rgb = [24, 24, 24];
const WHITE: Rgb = [255, 255, 255];
const RED: Rgb = [255, 0, 0];
const GREEN: Rgb = [0, 255, 0];
const BLUE: Rgb = [0, 0, 255];

function hue(degrees: number): Rgb {
  const channel = (offset: number) => {
    const h = (((degrees + offset) % 360) + 360) % 360;
    return Math.round(255 * Math.min(1, Math.max(0, Math.abs(h - 180) / 60 - 1)));
  };
  return [channel(0), channel(-120), channel(-240)];
}

// Color of the LED at x, y (top left is 0, 0), before color order and brightness
export function patternColor(toy: LedToy, pattern: TestPattern, x: number, y: number, timeMs: number): Rgb {
  const step = (count: number) => {
    // Long ones move faster, so a sweep never takes more than about 6 seconds
    const stepMs = Math.min(150, 6000 / count);
    return Math.floor(timeMs / stepMs) % count;
  };
  switch (pattern) {
    case 'orientation': {
      const left = x === 0;
      const top = y === 0;
      if (left && top) return RED;
      if (top && x === toy.width - 1) return GREEN;
      if (left && y === toy.height - 1) return BLUE;
      return DIM;
    }
    case 'columns': return x === step(toy.width) ? WHITE : BLACK;
    case 'rows': return y === step(toy.height) ? WHITE : BLACK;
    case 'chain': return ledIndex(toy, x, y) === step(ledCount(toy)) ? WHITE : BLACK;
    case 'colors': return [RED, GREEN, BLUE][Math.floor(timeMs / 1000) % 3];
    case 'rainbow': return hue((x + y) * 12 - timeMs / 8);
  }
}

// The colors of all outputs in the order the LEDs want them, 3 bytes per LED.
// brightness: 0-1, on top of the brightness of the toys.
export function renderOutputs(
  layout: LedLayout, pattern: TestPattern, timeMs: number, brightness: number, only: LedToy | null = null
): Uint8Array[] {
  const outputs = stripLengths(layout).map((leds) => new Uint8Array(leds * 3));
  for (const toy of layout.toys) {
    if (only && toy !== only) continue;
    const output = outputs[toy.output - 1];
    const offset = offsetOnOutput(layout, toy);
    const order = [...toy.colorOrder].map((c) => 'RGB'.indexOf(c));
    const scale = brightness * Math.pow(toy.brightness / 100, BRIGHTNESS_GAMMA);
    for (let y = 0; y < toy.height; y++) {
      for (let x = 0; x < toy.width; x++) {
        const color = patternColor(toy, pattern, x, y, timeMs);
        const position = (offset + ledIndex(toy, x, y)) * 3;
        for (let c = 0; c < 3; c++) output[position + c] = Math.floor(color[order[c]] * scale);
      }
    }
  }
  return outputs;
}

// ---- test frames ----
// Whole HID reports for the firmware, see LedStrips.h

const LED_TEST = 17;
const FRAME_SIZE = 63;
const LEDS_PER_FRAME = 18;
enum Op { END = 0, BEGIN = 1, LEDS = 2, FILL = 3, SHOW = 4 }

export enum LedTestResult { OK = 1, NO_MEMORY = 2, DOF_ACTIVE = 3 }

function frame(op: Op, args: number[] = [], data: ArrayLike<number> = []): number[] {
  const bytes = new Array<number>(FRAME_SIZE).fill(0);
  bytes[1] = 250;
  bytes[2] = LED_TEST;
  bytes[3] = op;
  args.forEach((value, i) => bytes[4 + i] = value);
  Array.from(data).forEach((value, i) => bytes[9 + i] = value);
  return bytes;
}

export const beginFrame = (leds: number) => frame(Op.BEGIN, [leds >> 8, leds & 255]);
export const endFrame = () => frame(Op.END);

// Frames that turn `before` (what the board has) into `after`, and show it. LEDs that
// don't change are left out. An undefined `before` sends everything.
export function updateFrames(before: Uint8Array[] | undefined, after: Uint8Array[]): number[][] {
  const frames: number[][] = [];
  after.forEach((colors, strip) => {
    const old = before?.[strip];
    const leds = colors.length / 3;
    const same = (a: number, b: number) =>
      colors[a * 3] === colors[b * 3] && colors[a * 3 + 1] === colors[b * 3 + 1] && colors[a * 3 + 2] === colors[b * 3 + 2];
    const changed = (i: number) => !old || old.length !== colors.length
      || old[i * 3] !== colors[i * 3] || old[i * 3 + 1] !== colors[i * 3 + 1] || old[i * 3 + 2] !== colors[i * 3 + 2];
    let i = 0;
    while (i < leds) {
      if (!changed(i)) { i++; continue; }
      let run = 1;
      while (i + run < leds && same(i, i + run)) run++;
      if (run > LEDS_PER_FRAME) {
        frames.push(frame(Op.FILL, [strip, i >> 8, i & 255, run >> 8, run & 255], colors.subarray(i * 3, i * 3 + 3)));
        i += run;
      } else {
        const count = Math.min(LEDS_PER_FRAME, leds - i);
        frames.push(frame(Op.LEDS, [strip, i >> 8, i & 255, count], colors.subarray(i * 3, (i + count) * 3)));
        i += count;
      }
    }
  });
  frames.push(frame(Op.SHOW)); // also when nothing changed: it keeps the test alive
  return frames;
}

// ---- Cabinet.xml ----

const escapeXml = (text: string) => text
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function element(indent: string, name: string, fields: [string, string | number][]): string {
  const lines = fields.map(([key, value]) => `${indent}  <${key}>${escapeXml(String(value))}</${key}>`);
  return [`${indent}<${name}>`, ...lines, `${indent}</${name}>`].join('\n');
}

// The board looks like a Wemos D1 strip controller to DOF
function controllerXml(layout: LedLayout, comPort: string, indent: string): string {
  return element(indent, 'WemosD1MPStripController', [
    ['Name', CONTROLLER_NAME],
    ...stripLengths(layout).map((leds, i): [string, number] => [`NumberOfLedsStrip${i + 1}`, leds]),
    ['ComPortName', comPort],
    ['ComPortTimeOutMs', 500],
    ['ComPortDtrEnable', 'true'],
    ['SendPerLedstripLength', 'true'],
    ['UseCompression', 'true'],
  ]);
}

function toyXml(layout: LedLayout, toy: LedToy, indent: string): string {
  return element(indent, 'LedStrip', [
    ['Name', toy.name.trim()],
    ['Width', toy.width],
    ['Height', toy.height],
    ['LedStripArrangement', toy.arrangement],
    ['ColorOrder', toy.colorOrder],
    ['FirstLedNumber', firstLedNumber(layout, toy)],
    ['FadingCurveName', 'Linear'],
    ['Brightness', toy.brightness],
    ['OutputControllerName', CONTROLLER_NAME],
  ]);
}

const columnXml = (toy: LedToy, indent: string) => element(indent, 'LedWizEquivalentOutput', [
  ['OutputName', toy.name.trim()],
  ['LedWizEquivalentOutputNumber', toy.column],
]);

function equivalentXml(layout: LedLayout, indent: string): string {
  return [
    `${indent}<LedWizEquivalent>`,
    `${indent}  <Name>${equivalentName(layout)}</Name>`,
    `${indent}  <Outputs>`,
    ...layout.toys.map((toy) => columnXml(toy, `${indent}    `)),
    `${indent}  </Outputs>`,
    `${indent}  <LedWizNumber>${layout.iniNumber}</LedWizNumber>`,
    `${indent}</LedWizEquivalent>`,
  ].join('\n');
}

const equivalentName = (layout: LedLayout) => `LedWizEquivalent ${layout.iniNumber}`;

export function createCabinetXml(layout: LedLayout, comPort: string): string {
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<Cabinet xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">',
    '  <Name>PinOne Cabinet</Name>',
    '  <!-- Finds the PinOne itself (outputs 1-63), which uses its own ini file -->',
    '  <AutoConfigEnabled>true</AutoConfigEnabled>',
    '  <OutputControllers>',
    controllerXml(layout, comPort, '    '),
    '  </OutputControllers>',
    '  <Toys>',
    ...layout.toys.map((toy) => toyXml(layout, toy, '    ')),
    equivalentXml(layout, '    '),
    '  </Toys>',
    '</Cabinet>',
    '',
  ].join('\n');
}

// Puts the LEDs in an existing Cabinet.xml. What an earlier run of this tool added is
// replaced, everything else stays as it is. Throws an Error with a message for the user
// when that can't be done.
export function mergeCabinetXml(existing: string, layout: LedLayout, comPort: string): string {
  const doc = new DOMParser().parseFromString(existing.replace(/^\uFEFF/, ''), 'text/xml');
  const root = doc.documentElement;
  if (doc.getElementsByTagName('parsererror').length || root?.nodeName !== 'Cabinet') {
    throw new Error('The selected file is not a valid Cabinet.xml.');
  }

  const children = (parent: Element, name?: string) =>
    Array.from(parent.children).filter((child) => !name || child.nodeName === name);
  const text = (parent: Element, name: string) => children(parent, name)[0]?.textContent?.trim() ?? '';
  const remove = (node: Element) => {
    const space = node.previousSibling;
    if (space?.nodeType === Node.TEXT_NODE && !space.textContent?.trim()) space.remove();
    node.remove();
  };
  const append = (parent: Element, xml: string, indent: string) => {
    const parsed = new DOMParser().parseFromString(xml, 'text/xml').documentElement;
    const last = parent.lastChild;
    if (last?.nodeType === Node.TEXT_NODE && !last.textContent?.trim()) last.remove();
    parent.append(doc.createTextNode(`\n${indent}`), doc.importNode(parsed, true), doc.createTextNode(`\n${indent.slice(2)}`));
  };
  const section = (name: string) => {
    if (!children(root, name).length) append(root, `<${name}></${name}>`, '  ');
    return children(root, name)[0];
  };

  const controllers = section('OutputControllers');
  const toys = section('Toys');
  children(controllers).filter((c) => text(c, 'Name') === CONTROLLER_NAME).forEach(remove);
  const ownToys = children(toys, 'LedStrip').filter((toy) => text(toy, 'OutputControllerName') === CONTROLLER_NAME);
  const ownNames = new Set(ownToys.map((toy) => text(toy, 'Name')));
  ownToys.forEach(remove);
  for (const equivalent of children(toys, 'LedWizEquivalent')) {
    const outputs = children(equivalent, 'Outputs')[0];
    if (!outputs) continue;
    const own = children(outputs).filter((output) => ownNames.has(text(output, 'OutputName')));
    own.forEach(remove);
    if (own.length && !children(outputs).length) remove(equivalent);
  }

  const taken = new Set(children(toys).map((toy) => text(toy, 'Name').toLowerCase()));
  const clash = layout.toys.find((toy) => taken.has(toy.name.trim().toLowerCase()));
  if (clash) {
    throw new Error(`The file already has a toy named "${clash.name}" that wasn't added by this tool. Rename one of them.`);
  }
  const port = children(controllers).find((c) => text(c, 'ComPortName').toLowerCase() === comPort.toLowerCase());
  if (port) {
    throw new Error(`"${text(port, 'Name')}" in the file already uses ${comPort}. Remove it from the file first.`);
  }

  append(controllers, controllerXml(layout, comPort, '    ').trim(), '    ');
  layout.toys.forEach((toy) => append(toys, toyXml(layout, toy, '    ').trim(), '    '));

  // DOF uses only the first LedWizEquivalent of a number, so add to the one that is there
  const equivalent = children(toys, 'LedWizEquivalent').find((e) => text(e, 'LedWizNumber') === String(layout.iniNumber));
  if (!equivalent) {
    append(toys, equivalentXml(layout, '    ').trim(), '    ');
  } else {
    let outputs = children(equivalent, 'Outputs')[0];
    if (!outputs) {
      append(equivalent, '<Outputs></Outputs>', '      ');
      outputs = children(equivalent, 'Outputs')[0];
    }
    for (const output of children(outputs)) {
      const column = parseInt(text(output, 'LedWizEquivalentOutputNumber'), 10);
      const overlap = layout.toys.find((toy) => Math.abs(toy.column - column) < COLUMNS_PER_TOY);
      if (overlap) {
        throw new Error(`"${overlap.name}" uses the same DOF port as "${text(output, 'OutputName')}" in the file (ini file ${layout.iniNumber}). Change its port.`);
      }
    }
    layout.toys.forEach((toy) => append(outputs, columnXml(toy, '        ').trim(), '        '));
  }

  // DOF only finds the PinOne's normal outputs by itself while this is on
  const auto = children(root, 'AutoConfigEnabled')[0];
  if (auto) auto.textContent = 'true';

  const xml = new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>\s*/, '');
  return `<?xml version="1.0" encoding="utf-8"?>\n${xml}\n`;
}
