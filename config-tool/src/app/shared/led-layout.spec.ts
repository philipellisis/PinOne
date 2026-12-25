import {
  LedLayout, LedToy, PANEL_ARRANGEMENTS, beginFrame, createCabinetXml, emptyLayout, firstLedNumber,
  layoutErrors, ledIndex, mergeCabinetXml, newToy, parseLayout, renderOutputs, stripLengths, updateFrames,
} from './led-layout';

function layoutWith(...toys: Partial<LedToy>[]): LedLayout {
  const layout = emptyLayout();
  for (const toy of toys) layout.toys.push({ ...newToy(layout, toy.type ?? 'strip'), ...toy });
  return layout;
}

const parse = (xml: string) => new DOMParser().parseFromString(xml, 'text/xml');
const texts = (xml: string, tag: string) => Array.from(parse(xml).getElementsByTagName(tag)).map((e) => e.textContent);

// The firmware's side of the frames (LedStrips::handleTestFrame)
function applyFrames(frames: number[][], strips: number[][]): void {
  for (const f of frames) {
    expect(f.length).toBe(63);
    expect(f.slice(0, 3)).toEqual([0, 250, 17]);
    expect(f.every((b) => Number.isInteger(b) && b >= 0 && b <= 255)).toBe(true);
    const first = f[5] * 256 + f[6];
    if (f[3] === 2) for (let i = 0; i < f[7] * 3; i++) strips[f[4]][first * 3 + i] = f[9 + i];
    if (f[3] === 3) for (let i = 0; i < (f[7] * 256 + f[8]) * 3; i++) strips[f[4]][first * 3 + i] = f[9 + i % 3];
  }
}

describe('LED layout', () => {
  it('numbers chained toys and outputs without gaps, like DOF', () => {
    const layout = layoutWith(
      { name: 'A', output: 3, width: 1, height: 10 }, { name: 'B', output: 1, width: 1, height: 20 },
      { name: 'C', output: 3, width: 1, height: 5 });
    expect(stripLengths(layout)).toEqual([20, 0, 15, 0, 0, 0, 0, 0, 0, 0]);
    expect(layout.toys.map((toy) => firstLedNumber(layout, toy))).toEqual([21, 1, 31]);
  });

  it('uses every LED exactly once in every arrangement', () => {
    for (const arrangement of PANEL_ARRANGEMENTS) {
      // DOF's two alternate right-to-left column arrangements are only right for even widths
      const [toy] = layoutWith({ type: 'panel', width: 6, height: 3, arrangement }).toys;
      const seen = new Set<number>();
      for (let y = 0; y < 3; y++) for (let x = 0; x < 6; x++) seen.add(ledIndex(toy, x, y));
      expect([...seen].sort((a, b) => a - b)).toEqual(Array.from({ length: 18 }, (_, i) => i));
    }
  });

  it('starts at the corner the arrangement says', () => {
    const at = (arrangement: any, x: number, y: number) =>
      ledIndex(layoutWith({ type: 'panel', width: 4, height: 2, arrangement }).toys[0], x, y);
    expect(at('LeftRightTopDown', 0, 0)).toBe(0);
    expect(at('BottomUpRightLeft', 3, 1)).toBe(0);
    expect(at('TopDownAlternateLeftRight', 1, 1)).toBe(2);
    expect(at('TopDownAlternateRightLeft', 3, 0)).toBe(0);
    expect(at('BottomUpAlternateRightLeft', 3, 1)).toBe(0);
  });

  it('finds mistakes', () => {
    expect(layoutErrors(layoutWith({}, {}))).toEqual([]);
    expect(layoutErrors(layoutWith({ name: 'x' }, { name: 'X' })).join()).toContain('more than once');
    expect(layoutErrors(layoutWith({ height: 400, output: 1 }, { height: 201, output: 1 })).join()).toContain('601');
    expect(layoutErrors(layoutWith({ column: 1 }, { column: 3 })).join()).toContain('overlap');
    expect(layoutErrors(layoutWith({ height: null as any })).join()).toContain('whole number');
  });

  it('survives being saved', () => {
    const layout = layoutWith({}, { type: 'panel' }, { type: 'ring' });
    expect(parseLayout(JSON.parse(JSON.stringify(layout)))).toEqual(layout);
    expect(parseLayout({ version: 1 })).toBeNull();
    expect(parseLayout(null)).toBeNull();
  });
});

describe('LED test', () => {
  it('sends colors in the order of the LEDs', () => {
    const layout = layoutWith({ output: 2, width: 1, height: 3, colorOrder: 'GRB', arrangement: 'BottomUpLeftRight' });
    const strip = renderOutputs(layout, 'orientation', 0, 1)[1];
    expect(Array.from(strip.slice(6))).toEqual([0, 255, 0]);   // top is the last LED, red
    expect(Array.from(strip.slice(0, 3))).toEqual([0, 0, 255]); // bottom is blue
  });

  it('keeps the board in step with frames that only hold the changes', () => {
    const layout = layoutWith({ output: 1, height: 600 }, { type: 'panel', output: 4 }, { type: 'ring', output: 10 });
    for (const pattern of ['orientation', 'columns', 'rows', 'chain', 'colors', 'rainbow'] as const) {
      const board: number[][] = stripLengths(layout).map((n) => new Array<number>(n * 3).fill(0));
      let sent = stripLengths(layout).map((n) => new Uint8Array(n * 3));
      for (let time = 0; time < 3000; time += 70) {
        const next = renderOutputs(layout, pattern, time, 0.3);
        const frames = updateFrames(sent, next);
        applyFrames(frames, board);
        expect(frames[frames.length - 1][3]).toBe(4);
        expect(board).toEqual(next.map((s) => Array.from(s)));
        sent = next;
      }
    }
    expect(updateFrames(sentTwice(), sentTwice()).length).toBe(1);
    expect(beginFrame(600).slice(3, 6)).toEqual([1, 2, 88]);
  });

  const sentTwice = () => [new Uint8Array(30)];
});

describe('Cabinet.xml', () => {
  const layout = layoutWith({ name: 'Left & Right', output: 1, height: 144 }, { type: 'panel', name: 'Back', output: 2 });

  it('creates a cabinet for DOF', () => {
    const xml = createCabinetXml(layout, 'COM7');
    expect(parse(xml).getElementsByTagName('parsererror').length).toBe(0);
    expect(texts(xml, 'ComPortName')).toEqual(['COM7']);
    expect(texts(xml, 'NumberOfLedsStrip1')).toEqual(['144']);
    expect(texts(xml, 'NumberOfLedsStrip2')).toEqual(['256']);
    expect(texts(xml, 'NumberOfLedsStrip10')).toEqual(['0']);
    expect(texts(xml, 'FirstLedNumber')).toEqual(['1', '145']);
    expect(texts(xml, 'OutputName')).toEqual(['Left & Right', 'Back']);
    expect(texts(xml, 'LedWizEquivalentOutputNumber')).toEqual(['1', '4']);
    expect(texts(xml, 'LedWizNumber')).toEqual(['30']);
  });

  const existing = `\uFEFF<?xml version="1.0"?>
<Cabinet>
  <Name>Mine</Name>
  <!-- keep me -->
  <AutoConfigEnabled>false</AutoConfigEnabled>
  <OutputControllers>
    <LedWiz><Name>Wiz</Name><Number>1</Number></LedWiz>
  </OutputControllers>
  <Toys>
    <Shaker><Name>Shaker</Name></Shaker>
    <LedWizEquivalent>
      <Name>Other 30</Name>
      <Outputs><LedWizEquivalentOutput><OutputName>Shaker</OutputName><LedWizEquivalentOutputNumber>20</LedWizEquivalentOutputNumber></LedWizEquivalentOutput></Outputs>
      <LedWizNumber>30</LedWizNumber>
    </LedWizEquivalent>
  </Toys>
</Cabinet>`;

  it('adds to a cabinet and keeps the rest', () => {
    const xml = mergeCabinetXml(existing, layout, 'COM7');
    expect(xml).toContain('keep me');
    expect(texts(xml, 'LedWizNumber')).toEqual(['30']);
    expect(texts(xml, 'OutputName')).toEqual(['Shaker', 'Left & Right', 'Back']);
    expect(texts(xml, 'AutoConfigEnabled')).toEqual(['true']);
    expect(parse(xml).getElementsByTagName('LedWiz').length).toBe(1);
  });

  it('replaces what it added before, also when it was renamed or renumbered', () => {
    for (const start of [existing, createCabinetXml(layout, 'COM3')]) {
      const once = mergeCabinetXml(start, layout, 'COM7');
      expect(mergeCabinetXml(once, layout, 'COM7')).toBe(once);
      const changed = layoutWith({ name: 'New', output: 5, height: 10 });
      changed.iniNumber = 31;
      const xml = mergeCabinetXml(once, changed, 'COM8');
      expect(texts(xml, 'ComPortName')).toEqual(['COM8']);
      expect(parse(xml).getElementsByTagName('LedStrip').length).toBe(1);
      expect(texts(xml, 'OutputName')).toEqual(start === existing ? ['Shaker', 'New'] : ['New']);
    }
  });

  it('refuses what DOF could not use', () => {
    expect(() => mergeCabinetXml('<Config/>', layout, 'COM7')).toThrow('not a valid');
    expect(() => mergeCabinetXml('nonsense', layout, 'COM7')).toThrow('not a valid');
    expect(() => mergeCabinetXml(existing, layoutWith({ name: 'shaker' }), 'COM7')).toThrow('Rename');
    expect(() => mergeCabinetXml(existing, layoutWith({ column: 19 }), 'COM7')).toThrow('same DOF port');
  });
});
