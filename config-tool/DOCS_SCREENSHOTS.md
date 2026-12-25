# Updating the docs screenshots

The config tool screenshots on the docs site (the `csd-docs` repo,
`docs/PinOneUltra/Configuring/img`) are taken automatically by
[scripts/docs-screenshots.js](scripts/docs-screenshots.js). It starts the built app with
Playwright, connects to a simulated PinOne (or a real one), opens each page, turns on the
sections the docs describe, and saves the PNGs straight into the docs repo.

## Quick start

From the `config-tool` folder, with the `csd-docs` repo checked out at `C:\git\csd-docs`:

```powershell
npm run docs:screenshots
```

This builds the app (`npm run build:prod`) and then writes the screenshots over the
existing ones in `C:\git\csd-docs\docs\PinOneUltra\Configuring\img`. Afterwards, look
through the changes in the `csd-docs` repo and commit them there.

If the app is already built, skip the build:

```powershell
node scripts/docs-screenshots.js
```

A window opens and steps through the pages on its own, which takes about a minute.
Don't click in it while it runs.

## Simulated or real board

By default the script uses the simulated board ([app/simulatedBoard.ts](app/simulatedBoard.ts)),
so no hardware is needed and every run gives the same factory default screens: all
expansion boards and the accelerometer show as connected, and Wi-Fi shows as connected.

To use the PinOne plugged in over USB instead:

```powershell
node scripts/docs-screenshots.js --hardware
```

The script never clicks **Save Config** on a real board, so the board's configuration is
not changed. The screenshots show what is saved on that board (calibration, mappings and
any Wi-Fi network or address it reports), so check them before publishing. The simulator
is the better choice for the docs.

The board's firmware needs to match the tool's version, otherwise the "Version Mismatch"
dialog appears. The script closes it, but the header then shows the mismatched version.

## Options

| Option | What it does |
|---|---|
| `--hardware` | Use the real PinOne instead of the simulator. |
| `--out <folder>` | Write the PNGs somewhere else, for example to review them before replacing the docs images. |
| `--only <names>` | Only take some shots, comma separated, e.g. `--only settings,settings-wifi`. |
| `--width <px>` | Window width in CSS pixels. Default 1280. |
| `--scale <n>` | Pixel ratio of the PNGs. Default 1.5, so a full-width shot is 1920 pixels wide. |
| `--dark` | Use the dark theme. |
| `--show-names` | Keep the input/output names saved on this PC instead of the defaults. |

Pass options through npm with `--`, e.g. `npm run docs:screenshots -- --only steam`.

The docs folder comes from the `CSD_DOCS_DIR` environment variable when it is set
(the path to the root of the `csd-docs` repo), otherwise `C:\git\csd-docs`. If neither
exists, the PNGs go to `docs-screenshots/` in this folder, which git ignores.

## What it captures

| File | Docs page | Shows |
|---|---|---|
| `mainWindowDisconnected.png` | Configuring/index | Start screen before connecting |
| `mainWindowConnected.png` | Configuring/index | Home page after connecting |
| `accelerometer.png` | accelerometer | Whole page, with Soft Limit and Velocity Output turned on |
| `buttons.png` | inputs | Whole Inputs page, including all 32 inputs |
| `input-options.png` | inputs | The options dialog of one input |
| `inputs-gamepad-axes.png` | inputs | The Gamepad Axes card |
| `Outputs.png` | outputs | Top of the Outputs page |
| `led-strips.png` | (new page) | Whole LED Strips page with a strip, a panel and a ring |
| `plunger.png` | plunger | Whole page |
| `settings.png` | mainSettings | Whole page |
| `settings-wifi.png` | mainSettings | The Wi-Fi DOF card, enabled with the network "MyNetwork" |
| `steam.png` | steam | Whole Controller page |
| `controller-xbox.png` | steam | Stick axes, Xbox/XInput modes and rumble, with XInput mode on |
| `ir.png` | ir-settings | Whole page |

Toggles the script turns on are only changed in the tool. Only the simulator gets a
**Save Config** (so it reports the Wi-Fi network as connected).

## Adding or changing a shot

Each shot is an entry in the `SHOTS` list in
[scripts/docs-screenshots.js](scripts/docs-screenshots.js). An entry has a `name` (the
PNG file name without `.png`) and a `run` function that gets the page ready and calls
`shoot()` in one of these ways:

- `shoot({ fullPage: true })`: the whole page, however long it is.
- `shoot({ fullPage: false })`: just the window (1280 x 860).
- `shoot({ element: locator })`: one element, such as a card.
- `shoot({ region: [locator, locator, ...] })`: the rectangle that covers all the given elements.

Helpers: `goTo(page, 'settings')` opens a page from the side menu (the route names are in
`src/app/app-routing.module.ts`), and `setToggle(locator, true)` turns on the slide
toggle inside an element. See the existing entries for examples. Then reference the new
PNG from the docs page as `![image](./img/<name>.png)`.

If a UI change breaks a shot, the script stops and names the shot that failed. The cause
is usually a changed label that a locator looks for, such as `hasText: 'Gamepad Axes'`.

## Keeping the simulator current

The simulator has to send the same config layout as the firmware, or the tool rejects
it and the pages stay empty. When fields are added to the board config
(`BoardConfiguration.stringToConfig` in `src/app/shared/board-configuration.ts`), add the
matching values to `createDefaultConfig()` in [app/simulatedBoard.ts](app/simulatedBoard.ts)
and run `npm run electron:serve-tsc` to rebuild `app/simulatedBoard.js`. The simulator
reports the version in `package.json`, so a version bump needs no change there.

## Troubleshooting

- **"Process failed to launch!"**: something forces Electron to run as plain Node. The
  script removes `ELECTRON_RUN_AS_NODE` (set by VS Code's terminal), so check for other
  Electron-related environment variables.
- **"The app is not built"**: run `npm run build:prod`, or use `npm run docs:screenshots`.
- **Times out on Connect with `--hardware`**: close any other copy of the config tool,
  and any DOF or frontend software using the PinOne, then try again.
