# Bumping the version

The config tool and the PinOne firmware share one version number (`major.minor.patch`).
**They must match exactly.** On connecting, the tool asks the board for its version and shows
a "Version Mismatch" dialog if it differs from the tool's own, telling the user to update the
firmware. So a bump always touches both parts of this repo and ends with a fresh firmware build
bundled into the config tool.

The firmware is in `PinOne-Ultra/` and the config tool is in `config-tool/`.

## Steps

1. **Firmware** (`PinOne-Ultra/`)
   - `Config.h`: change `#define FIRMWARE_VERSION "x.y.z"`. This one value is what the board
     reports to the tool (the `VERSION` admin command in `Communication.cpp`) and what it
     advertises over Bluetooth (device information revision strings).
   - `README.md`: update the line "PinOne Ultra reports version `x.y.z` to the config tool".

2. **Config tool** (`config-tool/`)
   - `package.json`: the top-level `"version"` (line 3).
   - `package-lock.json`: only the package's own two entries, on lines 3 and 9
     (the top-level `"version"` and the one under `packages: { "": ... }`).
     Do not touch the other `"version"` lines; those are dependencies.
   - `src/app/connect/connect.component.ts`: both
     - `private version = [x, y, z];` (the firmware version the tool expects), and
     - `softwareVersion: string = 'x.y.z';` (shown on the connect screen).


3. **Check nothing was missed**, from the `config-tool` folder:
   `git grep -n "OLD_VERSION" -- package.json package-lock.json src` (for example `3\.2\.0`)
   should only match dependency lines in `package-lock.json`. Also search the
   firmware for the old version, from the repo root
   (`git grep -n "OLD_VERSION" -- PinOne-Ultra`); it should find nothing.



## Choosing the number

Past bumps: 3.0.0 to 3.1.0 to 3.2.0 for features, so a new feature bumps the minor number.
A bug fix with no new feature (for example the Meta Quest pairing fix) bumps the patch number,
3.2.0 to 3.2.1.
