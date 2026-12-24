# PinOne

Firmware and configuration software for the PinOne virtual pinball controller by [Cleveland Software Design](https://www.clevelandsoftwaredesign.com).

| Folder | Contents |
|---|---|
| [PinOne-Ultra/](PinOne-Ultra/) | PinOne Ultra firmware for the ESP32-S3 (Arduino sketch). See its [README](PinOne-Ultra/README.md) for pin mapping, build settings and features |
| [config-tool/](config-tool/) | PinOne Config Tool, the Angular/Electron desktop app that configures the board and updates its firmware |

Installers for Windows, macOS and Linux are on the [releases page](https://github.com/philipellisis/PinOne/releases).

## Building the firmware

Install the board package and libraries listed in the [firmware README](PinOne-Ultra/README.md), then open `PinOne-Ultra/PinOne-Ultra.ino` in the Arduino IDE, or run:

```powershell
arduino-cli compile --fqbn esp32:esp32:esp32s3usbotg PinOne-Ultra
```

## Running the config tool from source

Requires Node.js 20.

```powershell
cd config-tool
npm ci
npm run electron:local
```

`npm run electron:build` creates the installer in `config-tool/release`.

## Releasing

1. If the version changes, follow [VERSION_BUMP.md](config-tool/VERSION_BUMP.md). The firmware and config tool versions must match.
2. Compile the firmware, then run `npm run copy-esp32` in `config-tool` to bundle the new build into the config tool. Commit the updated files in `config-tool/resources`.
3. Run the `Release` workflow from the GitHub Actions tab. It builds every platform and publishes the release.
4. Sign the Windows exe on the release with `config-tool/scripts/sign-release.ps1` (needs the signing token).
