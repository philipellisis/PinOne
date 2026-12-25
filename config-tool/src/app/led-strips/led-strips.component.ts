import { AfterViewInit, ChangeDetectorRef, Component, ElementRef, NgZone, OnDestroy, OnInit, QueryList, ViewChildren } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Subscription, firstValueFrom, filter, skip, timeout } from 'rxjs';
import { GenericDialogComponent } from '../generic-dialog/generic-dialog.component';
import { ConnectionService, LedTestStatus, MessageType } from '../shared/connection.service';
import {
  Arrangement, COLOR_ORDERS, LedLayout, LedTestResult, LedToy, LedToyType, PANEL_ARRANGEMENTS, STRIP_COUNT, STRIP_PINS,
  TEST_PATTERNS, TestPattern, beginFrame, createCabinetXml, emptyLayout, endFrame, layoutErrors, ledCount, mergeCabinetXml,
  newToy, parseLayout, patternColor, renderOutputs, stripLengths, updateFrames,
} from '../shared/led-layout';

declare const window: any;

const PINONE_VENDOR_ID = '39F5';
const FRAME_INTERVAL_MS = 40;
const START_TIMEOUT_MS = 2000;
// A WS2812 takes up to 60 mA at full white
const AMPS_PER_LED = 0.06;

// Where the first LED of a strip or ring is, and the DOF arrangement that means
interface StartOption { label: string; vertical: boolean; arrangement: Arrangement }
const STRIP_STARTS: StartOption[] = [
  { label: 'Vertical, first LED at the top', vertical: true, arrangement: 'TopDownLeftRight' },
  { label: 'Vertical, first LED at the bottom', vertical: true, arrangement: 'BottomUpLeftRight' },
  { label: 'Horizontal, first LED on the left', vertical: false, arrangement: 'LeftRightTopDown' },
  { label: 'Horizontal, first LED on the right', vertical: false, arrangement: 'RightLeftTopDown' },
];
const RING_STARTS: StartOption[] = [
  { label: 'Clockwise', vertical: false, arrangement: 'LeftRightTopDown' },
  { label: 'Counterclockwise', vertical: false, arrangement: 'RightLeftTopDown' },
];

@Component({
  selector: 'app-led-strips',
  templateUrl: './led-strips.component.html',
  styleUrls: ['./led-strips.component.scss']
})
export class LedStripsComponent implements OnInit, AfterViewInit, OnDestroy {
  readonly outputs = Array.from({ length: STRIP_COUNT }, (_, i) => ({ number: i + 1, pin: STRIP_PINS[i] }));
  readonly colorOrders = COLOR_ORDERS;
  readonly patterns = TEST_PATTERNS;
  readonly panelArrangements = PANEL_ARRANGEMENTS.map((value) => ({ value, label: LedStripsComponent.arrangementLabel(value) }));
  readonly ledCount = ledCount;

  layout: LedLayout = emptyLayout();
  errors: string[] = [];
  ports: { path: string; isPinOne: boolean }[] = [];

  pattern: TestPattern = 'orientation';
  testBrightness = 20;
  testToy: LedToy | null = null;   // null = everything
  testing = false;
  starting = false;
  testMessage = '';

  @ViewChildren('preview') private previews!: QueryList<ElementRef<HTMLCanvasElement>>;
  private connectionSubscription: Subscription | null = null;
  private testRun = 0;             // goes up when a test starts or stops, which ends the loop
  private testedLengths = '';
  private destroyed = false;
  private loaded = false;

  constructor(
    private connectionService: ConnectionService, private dialog: MatDialog,
    private cdr: ChangeDetectorRef, private zone: NgZone,
  ) {}

  async ngOnInit(): Promise<void> {
    this.connectionSubscription = this.connectionService.isConnected$.subscribe((connection) => {
      if (!connection.connected) this.stopTest();
    });
    const [saved] = await Promise.all([window.electronAPI.loadLedLayout(), this.refreshPorts()]);
    if (this.destroyed) return;
    this.layout = parseLayout(saved) ?? emptyLayout();
    this.loaded = true;
    this.errors = layoutErrors(this.layout);
    this.cdr.detectChanges();
    this.drawPreviews(0);
  }

  ngAfterViewInit(): void {
    this.previews.changes.subscribe(() => this.drawPreviews(0));
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.stopTest();
    this.connectionSubscription?.unsubscribe();
  }

  // ---- layout ----

  add(type: LedToyType): void {
    this.layout.toys.push(newToy(this.layout, type));
    this.changed();
  }

  remove(toy: LedToy): void {
    this.layout.toys = this.layout.toys.filter((other) => other !== toy);
    if (this.testToy === toy) this.testToy = null;
    this.changed();
  }

  // Toys on the same output are chained in list order
  move(index: number, by: number): void {
    const toys = this.layout.toys;
    [toys[index], toys[index + by]] = [toys[index + by], toys[index]];
    this.changed();
  }

  startOptions(toy: LedToy): StartOption[] {
    return toy.type === 'ring' ? RING_STARTS : STRIP_STARTS;
  }

  getStart(toy: LedToy): StartOption | undefined {
    return this.startOptions(toy).find((option) => option.arrangement === toy.arrangement);
  }

  setStart(toy: LedToy, option: StartOption): void {
    this.setSize(toy, ledCount(toy), option.vertical);
    toy.arrangement = option.arrangement;
    this.changed();
  }

  setCount(toy: LedToy, count: number): void {
    this.setSize(toy, count, !!this.getStart(toy)?.vertical);
    this.changed();
  }

  private setSize(toy: LedToy, count: number, vertical: boolean): void {
    toy.width = vertical ? 1 : count;
    toy.height = vertical ? count : 1;
  }

  changed(): void {
    this.errors = layoutErrors(this.layout);
    // The board was told the length of the strips when the test started
    if (this.testing && (this.errors.length || stripLengths(this.layout).join() !== this.testedLengths)) {
      this.stopTest();
      void this.startTest(this.testToy);
    }
    if (this.loaded) window.electronAPI.saveLedLayout(this.layout);
    this.cdr.detectChanges();
    if (!this.testing) this.drawPreviews(0);
  }

  get totalLeds(): number {
    return this.layout.toys.reduce((sum, toy) => sum + ledCount(toy), 0);
  }

  get maxAmps(): number {
    return this.layout.toys.reduce((sum, toy) => sum + ledCount(toy) * AMPS_PER_LED * Math.pow(toy.brightness / 100, 2.2), 0);
  }

  private static arrangementLabel(value: string): string {
    const zigzag = value.includes('Alternate');
    const parts: string[] = value.replace('Alternate', '').match(/LeftRight|RightLeft|TopDown|BottomUp/g) ?? [];
    const words: Record<string, string> = {
      LeftRight: 'left to right', RightLeft: 'right to left', TopDown: 'top to bottom', BottomUp: 'bottom to top',
    };
    const first = parts[0] === 'TopDown' || parts[0] === 'BottomUp' ? 'Columns' : 'Rows';
    return `${first} ${words[parts[0]]}, then ${words[parts[1]]}${zigzag ? ' (zigzag)' : ''}`;
  }

  // ---- test ----

  get patternHint(): string {
    return this.patterns.find((p) => p.id === this.pattern)?.hint ?? '';
  }

  async startTest(toy: LedToy | null): Promise<void> {
    this.testToy = toy;
    if (this.testing || this.starting || this.errors.length || !this.layout.toys.length) return;
    const run = ++this.testRun;
    this.starting = true;
    this.testMessage = '';

    // Nothing but this first frame may be sent before the board has answered: firmware
    // without LED support would take LED data for output commands
    const answer = firstValueFrom(this.connectionService.comPortData$.pipe(
      skip(1), filter((data) => data?.type === MessageType.LED_TEST), timeout(START_TIMEOUT_MS)))
      .then((data) => data?.ledTest ?? null, () => null);
    this.testedLengths = stripLengths(this.layout).join();
    await window.electronAPI.sendLedFrames([beginFrame(Math.max(...stripLengths(this.layout)))]);
    const status = await answer;
    this.starting = false;
    if (run !== this.testRun) {
      if (status) window.electronAPI.sendLedFrames([endFrame()]);
      return;
    }

    this.testMessage = this.startProblem(status);
    this.testing = !this.testMessage;
    this.cdr.detectChanges();
    if (this.testing) this.zone.runOutsideAngular(() => void this.runTest(run));
  }

  private startProblem(status: LedTestStatus | null): string {
    if (!status) return 'The board did not answer. Update its firmware: the version on it has no LED strip support.';
    if (status.result === LedTestResult.DOF_ACTIVE) return 'DOF is using the LEDs right now. Close the table and try again.';
    if (status.result !== LedTestResult.OK) return 'The board does not have enough free memory for this many LEDs. Spread them over more outputs.';
    const blocked = this.layout.toys.find((toy) => !((status.outputs >> (toy.output - 1)) & 1));
    if (blocked) return `Output ${blocked.output} can't be used on this board. Move "${blocked.name}" to another output.`;
    return '';
  }

  private async runTest(run: number): Promise<void> {
    const start = performance.now();
    let sent: Uint8Array[] | undefined;
    while (run === this.testRun) {
      const time = performance.now() - start;
      const colors = renderOutputs(this.layout, this.pattern, time, this.testBrightness / 100, this.testToy);
      const ok = await window.electronAPI.sendLedFrames(updateFrames(sent, colors));
      if (run !== this.testRun) return;
      if (!ok) {
        this.zone.run(() => {
          this.stopTest();
          this.testMessage = 'The test stopped: the connection to the board was lost.';
        });
        return;
      }
      sent = colors;
      this.drawPreviews(time);
      await new Promise((resolve) => setTimeout(resolve, Math.max(0, FRAME_INTERVAL_MS - (performance.now() - start - time))));
    }
  }

  stopTest(): void {
    this.testRun++;
    if (this.testing) window.electronAPI.sendLedFrames([endFrame()]);
    this.testing = false;
    if (!this.destroyed && this.previews) this.drawPreviews(0);
  }

  // ---- preview ----

  private drawPreviews(time: number): void {
    this.previews?.forEach((canvas, i) => {
      const toy = this.layout.toys[i];
      if (toy) this.drawPreview(canvas.nativeElement, toy, time, !this.testing || !this.testToy || this.testToy === toy);
    });
  }

  // What the LEDs should look like, at full brightness
  private drawPreview(canvas: HTMLCanvasElement, toy: LedToy, time: number, lit: boolean): void {
    const context = canvas.getContext('2d');
    if (!context || !(ledCount(toy) > 0) || ledCount(toy) > 1000) return;
    const ring = toy.type === 'ring';
    const size = 260;
    const cell = Math.max(1, Math.min(14, Math.floor(size / Math.max(toy.width, toy.height))));
    canvas.width = ring ? 130 : toy.width * cell;
    canvas.height = ring ? 130 : toy.height * cell;
    for (let y = 0; y < toy.height; y++) {
      for (let x = 0; x < toy.width; x++) {
        const [r, g, b] = lit ? patternColor(toy, this.pattern, x, y, time) : [0, 0, 0];
        context.fillStyle = `rgb(${Math.max(r, 40)}, ${Math.max(g, 40)}, ${Math.max(b, 40)})`;
        if (ring) {
          const angle = (x / toy.width) * 2 * Math.PI - Math.PI / 2;
          context.beginPath();
          context.arc(65 + 55 * Math.cos(angle), 65 + 55 * Math.sin(angle), Math.min(6, 150 / toy.width), 0, 2 * Math.PI);
          context.fill();
        } else {
          context.fillRect(x * cell, y * cell, Math.max(1, cell - 1), Math.max(1, cell - 1));
        }
      }
    }
  }

  // ---- Cabinet.xml ----

  async refreshPorts(): Promise<void> {
    const ports: { path: string; vendorId?: string }[] = await window.electronAPI.getBoardSerialPorts();
    this.ports = ports.map((port) => ({ path: port.path, isPinOne: port.vendorId?.toUpperCase() === PINONE_VENDOR_ID }));
  }

  get detectedPort(): string {
    return this.ports.find((port) => port.isPinOne)?.path ?? '';
  }

  get comPort(): string {
    return this.layout.comPort || this.detectedPort;
  }

  get portListed(): boolean {
    return this.ports.some((port) => port.path === this.layout.comPort);
  }

  get canExport(): boolean {
    return !this.errors.length && this.layout.toys.length > 0 && !!this.comPort;
  }

  async createCabinet(): Promise<void> {
    this.showSaved(await window.electronAPI.saveCabinetXml(createCabinetXml(this.layout, this.comPort)));
  }

  async updateCabinet(): Promise<void> {
    const file = await window.electronAPI.openCabinetXml();
    if (!file) return;
    if (file.error) {
      this.showMessage('Cabinet.xml', file.error);
      return;
    }
    let xml: string;
    try {
      xml = mergeCabinetXml(file.content, this.layout, this.comPort);
    } catch (error) {
      this.showMessage('Cabinet.xml was not changed', error instanceof Error ? error.message : String(error));
      return;
    }
    this.showSaved(await window.electronAPI.saveCabinetXml(xml, file.filePath));
  }

  private showSaved(result: { filePath: string; backupPath?: string } | { error: string } | null): void {
    if (!result) return;
    if ('error' in result) {
      this.showMessage('Cabinet.xml was not saved', result.error);
      return;
    }
    const backup = result.backupPath ? ` The previous version was kept as ${result.backupPath}.` : '';
    this.showMessage('Cabinet.xml saved', `Saved to ${result.filePath}.${backup}`);
  }

  private showMessage(title: string, message: string): void {
    this.dialog.open(GenericDialogComponent, { width: '500px', data: { title, message } });
  }
}
