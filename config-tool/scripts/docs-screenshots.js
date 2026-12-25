#!/usr/bin/env node
/*
 * Takes the config tool screenshots used by the csd-docs site
 * (docs/PinOneUltra/Configuring/img) by driving the built Electron app with
 * Playwright. See DOCS_SCREENSHOTS.md for how to use it.
 *
 *   npm run docs:screenshots                  build, then capture with the simulated board
 *   node scripts/docs-screenshots.js          capture only (app already built)
 *
 * Options:
 *   --hardware        use the PinOne plugged in over USB instead of the simulator.
 *                     Nothing is ever saved to the board in this mode.
 *   --out <dir>       folder to write the PNGs to. Default: the csd-docs image folder
 *                     (CSD_DOCS_DIR env var, or C:\git\csd-docs), falling back to
 *                     ./docs-screenshots when that folder doesn't exist.
 *   --only <names>    comma separated shot names to take (see SHOTS below), e.g.
 *                     --only settings,settings-wifi
 *   --width <px>      window width in CSS pixels (default 1280)
 *   --scale <n>       device pixel ratio of the PNGs (default 1.5)
 *   --dark            use the dark theme instead of the light one
 *   --show-names      keep your own input/output names instead of the defaults
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron: electron } = require('playwright');

const ROOT = path.join(__dirname, '..');

// ---- options ----

function parseArgs(argv) {
  const options = {
    hardware: false,
    out: null,
    only: null,
    width: 1280,
    height: 860,
    scale: 1.5,
    dark: false,
    showNames: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`${arg} needs a value`);
      return argv[++i];
    };
    switch (arg) {
      case '--hardware': options.hardware = true; break;
      case '--simulate': options.hardware = false; break;
      case '--out': options.out = path.resolve(next()); break;
      case '--only': options.only = next().split(',').map((s) => s.trim()).filter(Boolean); break;
      case '--width': options.width = parseInt(next(), 10); break;
      case '--scale': options.scale = parseFloat(next()); break;
      case '--dark': options.dark = true; break;
      case '--show-names': options.showNames = true; break;
      case '--help':
      case '-h':
        console.log(fs.readFileSync(__filename, 'utf-8').split('*/')[0]);
        process.exit(0);
        break;
      default:
        throw new Error(`Unknown option ${arg} (use --help)`);
    }
  }
  if (!options.out) {
    const docsRoot = process.env.CSD_DOCS_DIR || 'C:\\git\\csd-docs';
    const imgDir = path.join(docsRoot, 'docs', 'PinOneUltra', 'Configuring', 'img');
    options.out = fs.existsSync(imgDir) ? imgDir : path.join(ROOT, 'docs-screenshots');
  }
  return options;
}

// ---- helpers ----

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Sets the page size (CSS pixels) through the DevTools protocol. The pixel ratio
// comes from --force-device-scale-factor on the Electron command line, so the PNGs
// come out the same size whatever the monitor's scaling is.
async function setViewport(cdp, options, height) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: options.width,
    height: Math.ceil(height),
    deviceScaleFactor: 0,
    mobile: false,
  });
}

// Hides scrollbars, which would otherwise show up in every capture, and the label that
// says the board is simulated
const SCREENSHOT_CSS = `
  * { scrollbar-width: none !important; }
  ::-webkit-scrollbar { display: none !important; }
  mat-sidenav-content { overflow-x: hidden !important; }
  .simulation-badge { display: none !important; }
`;

// The page scrolls inside mat-sidenav-content, so a "full page" screenshot means
// making the viewport as tall as the toolbar plus everything in that container.
async function fitViewportToContent(page, cdp, options) {
  let height = options.height;
  for (let i = 0; i < 4; i++) {
    await setViewport(cdp, options, height);
    await sleep(250);
    const needed = await page.evaluate(() => {
      const toolbar = document.querySelector('mat-toolbar');
      const content = document.querySelector('mat-sidenav-content');
      const toolbarHeight = toolbar ? toolbar.getBoundingClientRect().height : 80;
      return toolbarHeight + (content ? content.scrollHeight : document.body.scrollHeight);
    });
    if (needed <= height && height - needed < 4) break;
    height = Math.max(options.height, needed + 2);
  }
}

// Closes any open Material dialog (e.g. "Configuration Saved")
async function closeDialogs(page) {
  const dialogButtons = page.locator('mat-dialog-container button');
  while (await dialogButtons.count()) {
    await dialogButtons.last().click();
    await sleep(300);
  }
}

// Turns a mat-slide-toggle on or off. `container` is a locator that holds the toggle.
async function setToggle(container, on) {
  const button = container.locator('mat-slide-toggle button[role="switch"]').first();
  await button.waitFor();
  const checked = (await button.getAttribute('aria-checked')) === 'true';
  if (checked !== on) {
    await button.click();
    await sleep(200);
  }
}

async function goTo(page, route) {
  await page.locator(`a[mat-list-item][routerlink="/${route}"]`).click();
  await page.waitForURL(new RegExp(`#?/${route}$`), { timeout: 5000 }).catch(() => {});
  await sleep(1500); // let the live data stream in
}

// Screenshot of the rectangle covering every element matched by the given locators
async function screenshotRegion(page, locators, file, padding = 12) {
  const boxes = [];
  for (const locator of locators) {
    const box = await locator.boundingBox();
    if (box) boxes.push(box);
  }
  if (!boxes.length) throw new Error(`Nothing to capture for ${path.basename(file)}`);
  const left = Math.max(0, Math.min(...boxes.map((b) => b.x)) - padding);
  const top = Math.max(0, Math.min(...boxes.map((b) => b.y)) - padding);
  const right = Math.max(...boxes.map((b) => b.x + b.width)) + padding;
  const bottom = Math.max(...boxes.map((b) => b.y + b.height)) + padding;
  await page.screenshot({ path: file, clip: { x: left, y: top, width: right - left, height: bottom - top } });
}

// ---- the shots ----
// Each shot: name (also the PNG name), and run(ctx) which leaves the page ready and
// takes the screenshot. They run in order and share one app session.

const SHOTS = [
  {
    name: 'mainWindowDisconnected',
    needsConnection: false,
    async run({ page, shoot, options }) {
      // Off, like when a customer starts the tool. The firmware options only show then.
      const header = page.locator('app-connect');
      await setToggle(header, false);
      await shoot({ fullPage: true });
      await setToggle(header, !options.hardware);
    },
  },
  {
    name: 'mainWindowConnected',
    async run({ page, shoot }) {
      await goTo(page, 'home');
      await shoot({ fullPage: true });
    },
  },
  {
    name: 'accelerometer',
    async run({ page, shoot }) {
      await goTo(page, 'accelerometer');
      // Show the soft limit and velocity sections the docs describe
      await setToggle(page.locator('.checkbox-container', { hasText: 'Enable Soft Limit' }), true);
      await setToggle(page.locator('.checkbox-container', { hasText: 'Enable Velocity Output' }), true);
      await sleep(1500);
      await shoot({ fullPage: true });
    },
  },
  {
    name: 'buttons',
    async run({ page, shoot }) {
      await goTo(page, 'inputs');
      await shoot({ fullPage: true });
    },
  },
  {
    name: 'input-options',
    async run({ page, shoot }) {
      await goTo(page, 'inputs');
      await page.locator('app-input-control').nth(4).locator('button', { hasText: 'Options' }).click();
      const dialog = page.locator('mat-dialog-container');
      await dialog.waitFor();
      await sleep(500);
      await shoot({ element: dialog });
      await closeDialogs(page);
    },
  },
  {
    name: 'inputs-gamepad-axes',
    async run({ page, shoot }) {
      await goTo(page, 'inputs');
      await shoot({ element: page.locator('mat-card', { hasText: 'Gamepad Axes' }).first() });
    },
  },
  {
    name: 'Outputs',
    async run({ page, shoot }) {
      await goTo(page, 'outputs');
      await shoot({ fullPage: false });
    },
  },
  {
    name: 'led-strips',
    async run({ page, shoot }) {
      await goTo(page, 'leds');
      for (const type of ['Strip', 'Panel', 'Ring']) {
        await page.locator('app-led-strips button', { hasText: `Add ${type}` }).click();
      }
      await page.locator('app-led-strips button', { hasText: 'Test Everything' }).click();
      await sleep(1000);
      await shoot({ fullPage: true });
      await page.locator('app-led-strips button', { hasText: 'Stop' }).click();
    },
  },
  {
    name: 'plunger',
    async run({ page, shoot }) {
      await goTo(page, 'plunger');
      await shoot({ fullPage: true });
    },
  },
  {
    name: 'settings',
    async run({ page, shoot }) {
      await goTo(page, 'settings');
      await shoot({ fullPage: true });
    },
  },
  {
    name: 'settings-wifi',
    async run({ page, shoot, options }) {
      await goTo(page, 'settings');
      const card = page.locator('mat-card.wifi-card');
      await setToggle(card, true);
      const ssid = card.locator('input').first();
      await ssid.fill('MyNetwork');
      await ssid.blur();
      if (!options.hardware) {
        // The simulator reports "connected" once it has a saved network. Never
        // saved on real hardware.
        await page.locator('app-connect button', { hasText: 'Save Config' }).click();
        await sleep(1000);
        await closeDialogs(page);
      }
      await sleep(2500); // the page polls the Wi-Fi status every 2 seconds
      await shoot({ element: card });
    },
  },
  {
    name: 'steam',
    async run({ page, shoot }) {
      await goTo(page, 'steam');
      await shoot({ fullPage: true });
    },
  },
  {
    name: 'controller-xbox',
    async run({ page, shoot }) {
      await goTo(page, 'steam');
      // Turning on USB XInput mode shows the rumble settings
      const xinput = page.locator('.device-name-section', { hasText: 'USB XInput Controller Mode' });
      await setToggle(xinput, true);
      await sleep(500);
      await shoot({
        region: [
          page.locator('.device-name-section', { hasText: 'Nudge Left/Right Axis' }),
          page.locator('.rumble-hint', { hasText: 'Restart the board' }),
          page.locator('.device-name-section', { hasText: 'Clear Bluetooth Pairings' }),
        ],
      });
    },
  },
  {
    name: 'ir',
    async run({ page, shoot }) {
      await goTo(page, 'ir');
      await shoot({ fullPage: true });
    },
  },
];

// ---- main ----

async function main() {
  const options = parseArgs(process.argv.slice(2));

  const mainJs = path.join(ROOT, 'app', 'main.js');
  const indexHtml = path.join(ROOT, 'dist', 'index.html');
  if (!fs.existsSync(mainJs) || !fs.existsSync(indexHtml)) {
    throw new Error('The app is not built. Run "npm run build:prod" first, or use "npm run docs:screenshots".');
  }
  const shots = options.only ? SHOTS.filter((s) => options.only.includes(s.name)) : SHOTS;
  if (options.only) {
    const unknown = options.only.filter((name) => !SHOTS.some((s) => s.name === name));
    if (unknown.length) throw new Error(`Unknown shot(s): ${unknown.join(', ')}. Known: ${SHOTS.map((s) => s.name).join(', ')}`);
  }
  fs.mkdirSync(options.out, { recursive: true });

  // A scratch APPDATA so the tool starts with the default input/output names
  // rather than the ones saved on this PC (they live in %APPDATA%\PinOne).
  const env = { ...process.env, PINONE_SIMULATE: options.hardware ? 'false' : 'true' };
  // VS Code's terminal sets this, which makes Electron run as plain Node and fail to launch
  delete env.ELECTRON_RUN_AS_NODE;
  let scratch = null;
  if (!options.showNames) {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'pinone-docs-'));
    env.APPDATA = scratch;
    env.HOME = scratch; // macOS/Linux use ~/Library/Application Support/PinOne or ~/.pinone
  }

  console.log(`Board:  ${options.hardware ? 'PinOne over USB' : 'simulated'}`);
  console.log(`Output: ${options.out}`);

  const app = await electron.launch({
    args: [`--force-device-scale-factor=${options.scale}`, mainJs],
    env,
    cwd: ROOT,
  });
  const written = [];
  let page = null;
  try {
    page = await app.firstWindow();
    await page.waitForLoadState('domcontentloaded');
    await page.locator('app-connect').waitFor();
    const cdp = await page.context().newCDPSession(page);
    await setViewport(cdp, options, options.height);
    await page.addStyleTag({ content: SCREENSHOT_CSS });

    // Theme
    const isDark = await page.evaluate(() => document.body.classList.contains('dark-theme'));
    if (isDark !== options.dark) {
      await page.locator('button[aria-label="Toggle theme"]').click();
    }
    await sleep(1000);

    let connected = false;
    const connect = async () => {
      await page.locator('app-connect button', { hasText: 'Connect' }).click();
      await page.locator('a[routerlink="/accelerometer"]').waitFor({ timeout: 15000 });
      await sleep(1500);
      await closeDialogs(page); // e.g. a version mismatch on real hardware
      connected = true;
    };

    for (const shot of shots) {
      if (shot.needsConnection !== false && !connected) await connect();
      const file = path.join(options.out, `${shot.name}.png`);
      const shoot = async ({ fullPage, element, region }) => {
        await page.mouse.move(0, 0); // no hover effects or tooltips
        await sleep(200);
        if (element) {
          await element.scrollIntoViewIfNeeded();
          await element.screenshot({ path: file });
        } else if (region) {
          await fitViewportToContent(page, cdp, options);
          await screenshotRegion(page, region, file);
          await setViewport(cdp, options, options.height);
        } else if (fullPage) {
          await fitViewportToContent(page, cdp, options);
          await page.screenshot({ path: file });
          await setViewport(cdp, options, options.height);
        } else {
          await setViewport(cdp, options, options.height);
          await page.screenshot({ path: file });
        }
      };
      process.stdout.write(`  ${shot.name}.png ... `);
      await shot.run({ page, shoot, options });
      console.log('done');
      written.push(file);
    }
  } finally {
    // Disconnect from the board first, as a user would; quitting while connected
    // runs an async cleanup in main.ts that can keep a real board's app open.
    if (page) {
      await closeDialogs(page).catch(() => {});
      const disconnect = page.locator('app-connect button', { hasText: 'Disconnect' });
      if (await disconnect.count().catch(() => 0)) {
        await disconnect.click().catch(() => {});
        await sleep(1000);
      }
    }
    const closed = await Promise.race([
      app.close().then(() => true, () => true),
      sleep(10000).then(() => false),
    ]);
    if (!closed) app.process().kill();
    if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
  }
  console.log(`\n${written.length} screenshot(s) written to ${options.out}`);
}

main().catch((error) => {
  console.error(`\n${error.message || error}`);
  process.exit(1);
});
