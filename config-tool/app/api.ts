
import { SerialPort } from 'serialport';
import { IBoard } from './boardInterface';
import { BoardFactory } from './boardFactory';
import { SimulatedBoard } from './simulatedBoard';
import { waitForConfigDevice } from './hidBoard';
import { triggerBootloaderReset } from './serialPort';
import { app, dialog, ipcMain, webContents } from 'electron';
import { ADMIN } from './models';
import { StringDecoder } from 'string_decoder';
import { execFile, spawnSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import * as HID from 'node-hid';
import { PINONE_VENDOR_ID, PINONE_BLE_PRODUCT_ID } from './pinOneUsbIds';

// HID report ID of the DOF-compatible output report on the PinOne ESP32
const BLE_OUTPUT_REPORT_ID = 3;
// VID/PID used by the ESP32 BLE device (fixed in firmware, independent of device name)
const BLE_VENDOR_ID  = PINONE_VENDOR_ID;
const BLE_PRODUCT_ID = PINONE_BLE_PRODUCT_ID;

let board: IBoard = BoardFactory.createBoard()


export const disconnectFromBoard = async () => {
  // Also when not open: close() stops the reconnect polling and a reset in progress
  board.close();
}

export const connectToBoard = async (port: string) => {
  if (board.isOpen()) {
    board.close();
  }
  let connected = await board.connect(port);
  board.onData(onData);
  if (connected) {
    return { connected: true };
  } else {
    return { connected: false, error: board.getLastError(), unresponsive: board.isUnresponsive() };
  }

}

export const getBoardSerialPorts = async () => {
  return SerialPort.list();
}

export const getConnectedStatus = async () => {
  return board.isOpen();
}

export const enableAdminFunction = async (admin: ADMIN) => {
  await board.enableAdminFunction(admin);
  console.log('admin function:', admin);
}

export const getConnectedComPort = async () => {
  return board.getIdentifier();
}

export const setOutputValue = async (output: number, value: number) => {
  await board.sendOutputValue(output, value);
}

export const sendBoardConfiguration = async (config: Uint8Array) => {
  return await board.sendConfig(config);
}

export const sendBleMap = async (mapBytes: Uint8Array) => {
  return await board.sendBleMap(mapBytes);
}

// version: what the simulated board reports, so it matches the tool that connects to it
export const setSimulationMode = async (enabled: boolean, version?: number[]) => {
  console.log('Setting simulation mode to:', enabled);

  // Also when not open: close() stops the reconnect polling and a reset in progress
  board.close();

  // Set simulation mode
  BoardFactory.setSimulationMode(enabled);

  // Create new board instance
  board = BoardFactory.createBoard();
  if (board instanceof SimulatedBoard && version?.length === 3) {
    board.setSimulatedVersion(version[0], version[1], version[2]);
  }

  return { simulationMode: enabled };
}

export const getSimulationMode = async () => {
  return { simulationMode: BoardFactory.getSimulationMode() };
}

// Bootloader triggering is always real-hardware serial (esptool needs a real
// COM port), independent of whichever IBoard transport handles admin/config
// traffic. In simulation mode there's no real device to reset, so fake the
// same "bootloader port appeared" response the old SimulatedBoard gave.
export const setBootloader = async (port: string) => {
  if (BoardFactory.getSimulationMode()) {
    await new Promise(resolve => setTimeout(resolve, 200));
    return 'SIMULATED_BOOTLOADER';
  }
  return await triggerBootloaderReset(port);
}

// Helper function to get app data directory
function getAppDataDir(): string {
  const platform = os.platform();
  let appDataPath: string;

  if (platform === 'win32') {
    appDataPath = path.join(process.env.APPDATA || '', 'PinOne');
  } else if (platform === 'darwin') {
    appDataPath = path.join(os.homedir(), 'Library', 'Application Support', 'PinOne');
  } else {
    appDataPath = path.join(os.homedir(), '.pinone');
  }

  // Ensure directory exists
  if (!fs.existsSync(appDataPath)) {
    fs.mkdirSync(appDataPath, { recursive: true });
  }

  return appDataPath;
}

// Path of a file with settings kept on this PC. Simulation mode has its own files, so
// trying things out doesn't change the setup of a real board.
function getSettingsPath(fileName: string): string {
  return path.join(getAppDataDir(), BoardFactory.getSimulationMode() ? `simulated-${fileName}` : fileName);
}

// Save additional config (input/output names and steam mappings) to local storage
export const saveAdditionalConfig = async (inputNames: string[], outputNames: string[], steamMappings?: { [key: string]: any }, deviceName?: string) => {
  try {
    const configPath = getSettingsPath('pinone-additional-config.pinc');

    const additionalConfig = {
      inputNames,
      outputNames,
      steamMappings: steamMappings || {},
      deviceName: deviceName || 'PinOne',
      version: 3 // Incremented for device name support
    };

    fs.writeFileSync(configPath, JSON.stringify(additionalConfig, null, 2), 'utf-8');
    console.log('[API] Additional config saved to:', configPath);
    return true;
  } catch (error) {
    console.error('[API] Error saving additional config:', error);
    return false;
  }
}

// Load additional config (input/output names and steam mappings) from local storage
export const loadAdditionalConfig = async () => {
  try {
    const configPath = getSettingsPath('pinone-additional-config.pinc');

    if (!fs.existsSync(configPath)) {
      console.log('[API] No additional config found, using defaults');
      return null;
    }

    const fileContent = fs.readFileSync(configPath, 'utf-8');
    const additionalConfig = JSON.parse(fileContent);

    // Backward compatibility: add steamMappings if not present (for version 1 configs)
    if (!additionalConfig.steamMappings) {
      additionalConfig.steamMappings = {};
    }

    // Backward compatibility: add deviceName if not present (for version 1-2 configs)
    if (!additionalConfig.deviceName) {
      additionalConfig.deviceName = 'PinOne';
    }

    console.log('[API] Additional config loaded from:', configPath);
    return additionalConfig;
  } catch (error) {
    console.error('[API] Error loading additional config:', error);
    return null;
  }
}

const ledLayoutPath = () => getSettingsPath('pinone-led-layout.json');

// The addressable LED setup is only used on the PC (tests and Cabinet.xml), so it is kept here
export const saveLedLayout = async (layout: unknown) => {
  try {
    fs.writeFileSync(ledLayoutPath(), JSON.stringify(layout, null, 2), 'utf-8');
    return true;
  } catch (error) {
    console.error('[API] Error saving the LED layout:', error);
    return false;
  }
}

export const loadLedLayout = async () => {
  try {
    if (!fs.existsSync(ledLayoutPath())) return null;
    return JSON.parse(fs.readFileSync(ledLayoutPath(), 'utf-8'));
  } catch (error) {
    console.error('[API] Error loading the LED layout:', error);
    return null;
  }
}

export const sendLedFrames = async (frames: number[][]) => {
  return await board.sendLedFrames(frames);
}

const cabinetFilters = [{ name: 'DOF cabinet', extensions: ['xml'] }];

// Lets the user pick an existing Cabinet.xml. Resolves null when cancelled.
export const openCabinetXml = async (): Promise<{ filePath: string; content: string } | { error: string } | null> => {
  const { filePaths } = await dialog.showOpenDialog({ title: 'Open Cabinet.xml', filters: cabinetFilters, properties: ['openFile'] });
  if (!filePaths?.length) return null;
  try {
    return { filePath: filePaths[0], content: fs.readFileSync(filePaths[0], 'utf-8') };
  } catch (error) {
    return { error: String(error) };
  }
}

// Writes a Cabinet.xml, to filePath or to where the user chooses. A file that is replaced
// is kept next to it as a backup. Resolves null when cancelled.
export const saveCabinetXml = async (content: string, filePath?: string): Promise<{ filePath: string; backupPath?: string } | { error: string } | null> => {
  const target = filePath ?? (await dialog.showSaveDialog({
    title: 'Save Cabinet.xml', defaultPath: 'Cabinet.xml', filters: cabinetFilters,
  })).filePath;
  if (!target) return null;
  try {
    let backupPath: string | undefined;
    if (fs.existsSync(target)) {
      const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
      backupPath = `${target}.${stamp}.bak`;
      fs.copyFileSync(target, backupPath);
    }
    fs.writeFileSync(target, content, 'utf-8');
    return { filePath: target, backupPath };
  } catch (error) {
    return { error: String(error) };
  }
}

export const backupConfiguration = async (configurationString: string) => {

  const { filePath } = await dialog.showSaveDialog({
    title: 'Save PinOneConfig File',
    defaultPath: 'backup.pinc',
    filters: [{ name: 'PinOneConfig Files', extensions: ['pinc'] }]
  });

  if (!filePath) {
    return false;
  }
  try {
    console.log('Saving configuration to:', filePath);
    console.log('Configuration:', configurationString);
    fs.writeFileSync(filePath, configurationString);
    return true;
  } catch (error) {
    console.error('Error backing up configuration:', error);
    return false;
  }
}

export const restoreConfiguration = async () => {
  const { filePaths } = await dialog.showOpenDialog({
    title: 'Open PinOneConfig File',
    filters: [{ name: 'PinOneConfig Files', extensions: ['pinc'] }]
  });

  if (!filePaths || filePaths.length === 0) {
    return "false";
  }

  const filePath = filePaths[0];

  try {
    console.log('Restoring configuration from:', filePath);
    const configurationString = fs.readFileSync(filePath, 'utf-8');
    return configurationString;
  } catch (error) {
    console.error('Error restoring configuration:', error);
    return "false";
  }
}

export const sendVDFFile = async (tbSteamSettings: string, tbVDFFile: string, bleSettings?: string) => {

  const filePath = tbVDFFile.trim();
  const appendString = tbSteamSettings;
  // Start of the USB entry built by the Steam config page
  const usbMappingId = "0300d335f53900000a92000000000000,PinOne Ultra,crc:35d3";

  // Check if the file exists
  if (!fs.existsSync(filePath)) {
    return false;
  }

  try {
    // Read all lines of the file
    const fileContent = fs.readFileSync(filePath, 'utf8');
    const lines = fileContent.split(/\r?\n/);

    // Create a new array to store the modified lines
    const modifiedLines: string[] = [];

    // Iterate through each line
    for (const line of lines) {
      // Remove any previously-injected PinOne lines (USB, BT-classic, or BLE)
      const isOldPinOneLine = line.includes(",PinOne Ultra,crc:") || line.includes("PinOne V2") || line.includes("PinOne BLE");
      if (isOldPinOneLine && line.endsWith('"')) {
        modifiedLines.push('"');
      } else if (!isOldPinOneLine) {
        modifiedLines.push(line);
      }

      if (line.includes("SDL_GamepadBind")) {
        // USB entry (primary)
        modifiedLines.push(appendString);
        // Same mappings for firmware 3.4.1, which had product ID 0x9208
        modifiedLines.push(appendString.replace(
          usbMappingId,
          "0300d335f53900000892000000000000,PinOne Ultra,crc:35d3"
        ));
        // Same mappings for firmware up to 3.4.0, which reported the name "PinOne V2"
        modifiedLines.push(appendString.replace(
          usbMappingId,
          "03006481f53900000892000000000000,PinOne V2,crc:8164"
        ));
        // BT-classic entry (same mappings, different GUID crc so Steam treats
        // it as a separate controller profile from the USB entry)
        modifiedLines.push(appendString.replace(
          usbMappingId,
          "03004751f53900000892000000000000,PinOne V2,crc:5147"
        ));
        // BLE entry — different GUID prefix and fixed button/axis layout
        if (bleSettings) {
          modifiedLines.push(bleSettings);
        }
      }
    }

    // Write the modified lines back to the file
    fs.writeFileSync(filePath, modifiedLines.join('\n'), 'utf8');

    return true;
  } catch (error) {
    console.error("An error occurred:", error);
    return false;
  }
}

function getResourcesPath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'resources')
    : path.join(__dirname, '..', 'resources');
}

// Path of this platform's esptool, checked to be runnable. Throws if it isn't.
function prepareEsptool(): string {
  const resourcesPath = getResourcesPath();
  const platform = os.platform();
  const arch = process.arch; // 'arm64' | 'x64' | ...
  let esptoolPath: string;

  if (platform === 'win32') {
    esptoolPath = path.join(resourcesPath, 'esptool.exe');
  } else if (platform === 'darwin') {
    esptoolPath = path.join(resourcesPath, arch === 'arm64' ? 'esptool_mac_arm64' : 'esptool_mac_x64');
  } else {
    esptoolPath = path.join(resourcesPath, arch === 'arm64' ? 'esptool_linux_arm64' : 'esptool_linux_x64');
  }

  console.log('Platform:', platform);
  console.log('esptoolPath:', esptoolPath);

  if (platform !== 'win32') {
    if (!fs.existsSync(esptoolPath)) {
      throw new Error(`esptool binary not found for ${platform}/${arch} at ${esptoolPath}`);
    }
    try {
      // Binaries ship executable already; this is a best-effort safety net.
      // Don't hard-fail if it throws (e.g. read-only signed .app bundle) as
      // long as the file is actually runnable.
      fs.chmodSync(esptoolPath, 0o755);
    } catch (chmodError) {
      console.warn('Could not chmod esptool (continuing):', chmodError);
      try {
        fs.accessSync(esptoolPath, fs.constants.X_OK);
      } catch {
        throw new Error(`esptool is not executable - ${chmodError}`);
      }
    }
    // macOS: strip the Gatekeeper quarantine flag so execFile() isn't killed
    // with SIGKILL ("cannot be opened because the developer cannot be
    // verified"). No-op if the attribute isn't present.
    if (platform === 'darwin') {
      try {
        spawnSync('/usr/bin/xattr', ['-c', esptoolPath]);
      } catch (xattrError) {
        console.warn('Could not clear quarantine attribute (continuing):', xattrError);
      }
    }
  }
  return esptoolPath;
}

// Restarts the board without flashing anything. The quick way is a request over the HID
// channel. If the board doesn't act on it (older firmware handles it on the task that may
// be the one that stopped), do what a firmware update does to restart the board: go
// through the ROM bootloader, whose trigger runs on the board's USB task.
export const resetBoard = async (port: string): Promise<{ success: boolean; error?: string }> => {
  try {
    if (await board.reset()) return { success: true };
    const hidError = board.getLastError();
    console.warn('[API] Reset over HID failed, trying the bootloader:', hidError);

    const esptoolPath = prepareEsptool(); // before the board is put in its bootloader
    const bootloaderPort = await setBootloader(port);
    if (bootloaderPort === '') return { success: false, error: hidError };
    await executeAvrdude(esptoolPath, [
      '--chip', 'esp32s3',
      '--port', bootloaderPort,
      '--before', 'default-reset',
      '--after', 'hard-reset',
      'read-mac',
    ], undefined, 30000);
    if (await waitForConfigDevice()) return { success: true };
    return { success: false, error: 'The board did not come back after the reset' };
  } catch (error) {
    console.error('[API] Board reset failed:', error);
    return { success: false, error: String(error) };
  }
}

export const uploadBootloader = async (port: string, resetButton: boolean, mainWindow?: any) => {

  let bootloaderPort = port;
  if (!resetButton) {
    // Auto reset: trigger bootloader via 1200 baud, then wait for new port
    bootloaderPort = await setBootloader(port);
  }

  if (bootloaderPort === "") {
    return false;
  }

  try {
    const resourcesPath = getResourcesPath();
    const esptoolPath = prepareEsptool();

    const bootloaderBinPath = path.join(resourcesPath, 'PinOne-Ultra.ino.bootloader.bin');
    const partitionsBinPath = path.join(resourcesPath, 'PinOne-Ultra.ino.partitions.bin');
    const bootApp0BinPath   = path.join(resourcesPath, 'boot_app0.bin');
    const mainBinPath       = path.join(resourcesPath, 'PinOne-Ultra.ino.bin');

    console.log('bootloaderPort:', bootloaderPort);

    const args = [
      '--chip', 'esp32s3',
      '--port', bootloaderPort,
      '--baud', '921600',
      '--before', 'default-reset',
      '--after', 'hard-reset',
      'write-flash',
      '-z',
      '--flash-mode', 'keep',
      '--flash-freq', 'keep',
      '--flash-size', 'keep',
      '0x0',    bootloaderBinPath,
      '0x8000', partitionsBinPath,
      '0xe000', bootApp0BinPath,
      '0x10000', mainBinPath,
    ];

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('firmware-progress', 'Starting firmware update...');
    }

    await executeAvrdude(esptoolPath, args, mainWindow, 60000);

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('firmware-progress', 'Firmware update completed successfully!');
    }

    return true;
  } catch (error) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('firmware-progress', `Error: ${error}`);
    }
    return false;
  }

}


export const createFirmwareUpdateFiles = async (port: string, xInput: boolean) => {
  try {
    const resourcesPath = app.isPackaged
      ? path.join(process.resourcesPath, 'resources')
      : path.join(__dirname, '..', 'resources');

    const platform = os.platform();
    const userHomeDir = os.homedir();
    const outputDir = path.join(userHomeDir, 'PinOne-Firmware-Update');

    // Create output directory if it doesn't exist
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    // Determine source files based on platform
    let avrdudeExeName: string;
    if (platform === 'win32') {
      avrdudeExeName = 'avrdude.exe';
    } else if (platform === 'darwin') {
      avrdudeExeName = 'avrdude_mac';
    } else {
      avrdudeExeName = 'avrdude';
    }

    const avrdudeExeSrc = path.join(resourcesPath, avrdudeExeName);
    const avrdudeConfSrc = path.join(resourcesPath, 'avrdude.conf');
    const hexFileName = xInput ? 'PinOneX.ino.hex' : 'PinOne.ino.hex';
    const hexFileSrc = path.join(resourcesPath, hexFileName);

    // Copy files to output directory
    const avrdudeExeDest = path.join(outputDir, avrdudeExeName);
    const avrdudeConfDest = path.join(outputDir, 'avrdude.conf');
    const hexFileDest = path.join(outputDir, hexFileName);

    fs.copyFileSync(avrdudeExeSrc, avrdudeExeDest);
    fs.copyFileSync(avrdudeConfSrc, avrdudeConfDest);
    fs.copyFileSync(hexFileSrc, hexFileDest);

    // Make avrdude executable on Unix-like systems
    if (platform !== 'win32') {
      fs.chmodSync(avrdudeExeDest, 0o755);
    }

    // Try to get bootloader port
    let bootloaderPort = '';
    let portObtained = false;
    try {
      bootloaderPort = await setBootloader(port);
      if (bootloaderPort && bootloaderPort !== '') {
        portObtained = true;
      }
    } catch (error) {
      console.log('Could not auto-detect bootloader port:', error);
    }

    // Create the script
    let scriptContent: string;
    let scriptFileName: string;

    if (platform === 'win32') {
      scriptFileName = 'update-firmware.cmd';
      const portPlaceholder = portObtained ? bootloaderPort : 'COM_PORT_HERE';
      scriptContent = `@echo off
REM PinOne Firmware Update Script
REM ${xInput ? 'XInput Firmware' : 'Standard Firmware'}
REM Generated by PinOne Config Tool

${!portObtained ? `REM ============================================
REM IMPORTANT: Replace COM_PORT_HERE with your actual COM port!
REM To find your COM port:
REM   1. Press the reset button on your PinOne board
REM   2. Open Device Manager and look for a new COM port
REM   3. Replace COM_PORT_HERE below with that port (e.g., COM5)
REM ============================================
` : `REM Bootloader port detected: ${bootloaderPort}
`}
cd /d "%~dp0"

echo Starting firmware update...
avrdude.exe -C avrdude.conf -v -patmega32u4 -cavr109 -P ${portPlaceholder} -b57600 -D -Uflash:w:${hexFileName}:i

if %ERRORLEVEL% EQU 0 (
    echo.
    echo Firmware update completed successfully!
) else (
    echo.
    echo Firmware update failed. Please check the COM port and try again.
)

pause
`;
    } else {
      // macOS or Linux
      scriptFileName = 'update-firmware.sh';
      const portPlaceholder = portObtained ? bootloaderPort : '/dev/tty.usbmodemXXXX';
      const avrdudeCmd = platform === 'darwin' ? './avrdude_mac' : './avrdude';

      scriptContent = `#!/bin/bash
# PinOne Firmware Update Script
# ${xInput ? 'XInput Firmware' : 'Standard Firmware'}
# Generated by PinOne Config Tool

${!portObtained ? `# ============================================
# IMPORTANT: Replace the port below with your actual port!
# To find your port:
#   1. Press the reset button on your PinOne board
#   2. Run: ls /dev/tty.usb* (macOS) or ls /dev/ttyACM* (Linux)
#   3. Replace the PORT variable below with the new port that appears
# ============================================
PORT="${portPlaceholder}"
` : `# Bootloader port detected: ${bootloaderPort}
PORT="${bootloaderPort}"
`}
cd "$(dirname "$0")"

echo "Starting firmware update..."
${avrdudeCmd} -C avrdude.conf -v -patmega32u4 -cavr109 -P "$PORT" -b57600 -D -Uflash:w:${hexFileName}:i

if [ $? -eq 0 ]; then
    echo ""
    echo "Firmware update completed successfully!"
else
    echo ""
    echo "Firmware update failed. Please check the port and try again."
fi
`;
    }

    const scriptPath = path.join(outputDir, scriptFileName);
    fs.writeFileSync(scriptPath, scriptContent, 'utf-8');

    // Make script executable on Unix-like systems
    if (platform !== 'win32') {
      fs.chmodSync(scriptPath, 0o755);
    }

    return {
      success: true,
      outputDir: outputDir,
      portObtained: portObtained,
      bootloaderPort: bootloaderPort,
      scriptFileName: scriptFileName
    };
  } catch (error) {
    console.error('Error creating firmware update files:', error);
    return {
      success: false,
      error: String(error)
    };
  }
}

// Resets the PinOne's USB device entries in Windows Device Manager by finding
// every device instance with a PinOne USB VID/PID (39F5/92xx, or 0E8F/9207 on
// older boards) and removing it via pnputil. Bluetooth entries are left alone. Windows re-creates the entries fresh the next
// time the device is plugged in. Requires administrator privileges, so the
// actual work runs in an elevated PowerShell process (triggers a UAC prompt)
// while this process waits for it to finish and reads back the result.
export const resetUsbDevices = async (): Promise<{ success: boolean; removedCount?: number; ids?: string[]; error?: string }> => {
  if (os.platform() !== 'win32') {
    return { success: false, error: 'USB reset is only supported on Windows.' };
  }

  const tmpDir = os.tmpdir();
  const stamp = Date.now();
  const scriptPath = path.join(tmpDir, `pinone-usb-reset-${stamp}.ps1`);
  const resultPath = path.join(tmpDir, `pinone-usb-reset-result-${stamp}.json`);

  const psScript = `
$ErrorActionPreference = 'Stop'
$result = @{ success = $true; ids = @(); errors = @() }
try {
    $output = pnputil /enum-devices
    $ids = @()
    foreach ($line in $output) {
        if ($line -match '^Instance ID:\\s*(.+)$') {
            $id = $matches[1].Trim()
            if ($id -match 'VID_(39F5&PID_92[0-9A-F]{2}|0E8F&PID_9207)') { $ids += $id }
        }
    }
    foreach ($id in $ids) {
        try {
            pnputil /remove-device "$id" | Out-Null
            $result.ids += $id
        } catch {
            $result.errors += "Failed to remove $($id): $_"
        }
    }
} catch {
    $result.success = $false
    $result.errors += "$_"
}
$result | ConvertTo-Json | Out-File -FilePath "${resultPath}" -Encoding utf8
`;

  fs.writeFileSync(scriptPath, psScript, 'utf-8');

  return new Promise((resolve) => {
    const elevateCommand = `Start-Process powershell -ArgumentList '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "${scriptPath}"' -Verb RunAs -Wait`;

    execFile('powershell.exe', ['-NoProfile', '-Command', elevateCommand], (error) => {
      try { fs.unlinkSync(scriptPath); } catch (_) { /* ignore */ }

      if (error) {
        resolve({ success: false, error: 'The operation was cancelled or administrator approval was not granted.' });
        return;
      }

      try {
        if (!fs.existsSync(resultPath)) {
          resolve({ success: false, error: 'No result was returned from the USB reset script.' });
          return;
        }

        let raw = fs.readFileSync(resultPath, 'utf-8');
        if (raw.charCodeAt(0) === 0xFEFF) {
          raw = raw.slice(1);
        }
        fs.unlinkSync(resultPath);
        const parsed = JSON.parse(raw);
        const ids: string[] = Array.isArray(parsed.ids) ? parsed.ids : (parsed.ids ? [parsed.ids] : []);
        const errors: string[] = Array.isArray(parsed.errors) ? parsed.errors : (parsed.errors ? [parsed.errors] : []);

        resolve({
          success: !!parsed.success && errors.length === 0,
          removedCount: ids.length,
          ids,
          error: errors.length > 0 ? errors.join('\n') : undefined,
        });
      } catch (parseError) {
        resolve({ success: false, error: `Error reading USB reset result: ${parseError}` });
      }
    });
  });
};

function executeAvrdude(avrdudeExePath: string, args: string[], mainWindow?: any, timeout: number = 10000): Promise<void> {
  return new Promise((resolve, reject) => {
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      if (child) {
        child.kill(); // Terminate the process
        reject(new Error('Execution timed out after 10 seconds.'));
      }
    }, timeout);

    const child = execFile(avrdudeExePath, args, (error, stdout, stderr) => {
      clearTimeout(timer); // Clear the timeout when the process ends
      if (timedOut) return; // Ignore any further processing if already timed out

      if (error) {
        console.error(`Error: ${error}`);
        reject(error);
      } else {
        console.log(`stdout: ${stdout}`);
        resolve();
      }
    });

    // Send stdout data to renderer in real-time
    if (child.stdout) {
      child.stdout.on('data', (data) => {
        const message = data.toString().trim();
        console.log(`stdout: ${message}`);
        if (mainWindow && !mainWindow.isDestroyed() && message) {
          mainWindow.webContents.send('firmware-progress', message);
        }
      });
    }

    // Send stderr data to renderer in real-time (avrdude outputs progress to stderr)
    if (child.stderr) {
      child.stderr.on('data', (data) => {
        const message = data.toString().trim();
        console.error(`stderr: ${message}`);
        if (mainWindow && !mainWindow.isDestroyed() && message) {
          mainWindow.webContents.send('firmware-progress', message);
        }
      });
    }
  });
}

// ---------------------------------------------------------------------------
//  BLE HID output report helpers
//  Writes directly to the PinOne BLE HID device so commands travel:
//  Config Tool → BLE HID Output Report (ID 3) → ESP32 → SPI MISO → PinOne
// ---------------------------------------------------------------------------

// Returns a list of all connected HID interfaces matching the PinOne BLE
// VID/PID.  Windows creates one HID interface per top-level Application
// Collection in the descriptor, so the device will appear multiple times:
//   • keyboard  usagePage=0x01 usage=0x06
//   • gamepad   usagePage=0x01 usage=0x05  ← Feature Report 3 lives here
export const listBleOutputDevices = async (): Promise<HID.Device[]> => {
  if (BoardFactory.getSimulationMode()) return []; // leave a real paired board alone
  const all = HID.devices().filter(d => d.vendorId === BLE_VENDOR_ID && d.productId === BLE_PRODUCT_ID);
  console.log('[BLE] All PinOne BLE HID interfaces:', JSON.stringify(all, null, 2));
  return all;
};

// Find the best HID interface to send the feature report to.
// Feature Report 3 is declared inside the Gamepad Application Collection
// (usage=0x05) in the HID descriptor, so Windows exposes it through the
// gamepad interface.  We use HidD_SetFeature() (sendFeatureReport) which
// bypasses class-driver filters, so any interface can be tried.
// Prefer the gamepad interface since that collection owns the report.
function findBleInterfaces(): HID.Device[] {
  const all = HID.devices().filter(d => d.vendorId === BLE_VENDOR_ID && d.productId === BLE_PRODUCT_ID);
  if (all.length === 0) return [];

  // Prefer gamepad collection (usagePage=0x01 usage=0x05) — Feature Report 3
  // is defined here after moving it out of the keyboard collection.
  const gamepads = all.filter(d => d.usagePage === 0x01 && d.usage === 0x05);
  if (gamepads.length > 0) {
    console.log('[BLE] Using gamepad interface for feature report:', gamepads.map(d => d.path));
    return gamepads;
  }

  // Fallback: try all interfaces if the gamepad one is missing
  console.log('[BLE] No gamepad interface found — will try all PinOne BLE interfaces');
  return all;
}

// Attempt to write a raw HID output report to the device, trying each
// candidate interface in order.  Returns on the first successful write.
async function writeHidOutputReport(
  reportBytes: number[]
): Promise<{ success: boolean; error?: string }> {
  const candidates = findBleInterfaces();
  if (candidates.length === 0) {
    return {
      success: false,
      error: 'PinOne BLE not found — ensure the ESP32 is paired and connected via Bluetooth.'
    };
  }

  const errors: string[] = [];
  for (const dev of candidates) {
    if (!dev.path) continue;
    let hid: HID.HID | undefined;
    try {
      hid = new HID.HID(dev.path);
      // node-hid on Windows requires the report ID as byte 0 of the write
      // buffer.  The BLE GATT layer strips the report ID before delivering
      // the payload to the NimBLE onWrite() callback (8 remaining bytes).
      // sendFeatureReport uses HidD_SetFeature() which goes directly to
      // the HID minidriver, bypassing the kbdhid.sys class-filter that
      // blocks plain WriteFile() on Windows keyboard interfaces.
      hid.sendFeatureReport(reportBytes);
      hid.close();
      console.log(`[BLE] Feature report succeeded on interface: usagePage=${dev.usagePage} usage=${dev.usage} path=${dev.path}`);
      return { success: true };
    } catch (err) {
      if (hid) { try { hid.close(); } catch (_) {} }
      const msg = `usagePage=${dev.usagePage} usage=${dev.usage}: ${String(err)}`;
      console.warn('[BLE] Write failed on interface:', msg);
      errors.push(msg);
    }
  }

  return {
    success: false,
    error: `All PinOne BLE interfaces rejected the write:\n${errors.join('\n')}`
  };
}

// Sends a single-output command (outputId 0-62, value 0-255) to the
// PinOne BLE via BLE HID Feature Report 3.
// Report layout: [reportId=3, 0xFF, outputId, value, 0, 0, 0, 0, 0]
export const sendBleOutputReport = async (
  outputId: number,
  value: number
): Promise<{ success: boolean; error?: string }> => {
  if (BoardFactory.getSimulationMode()) return { success: false, error: 'Not available in simulation mode.' };
  console.log(`[BLE] Sending single output ${outputId} = ${value}`);
  const result = await writeHidOutputReport(
    [BLE_OUTPUT_REPORT_ID, 0xFF, outputId & 0xFF, value & 0xFF, 0, 0, 0, 0, 0]
  );
  if (result.success) {
    console.log(`[BLE] Single output ${outputId} = ${value} sent`);
  } else {
    console.error('[BLE] sendBleOutputReport failed:', result.error);
  }
  return result;
};

// Sends a bank output command (bankIndex 0-8, 7 values 0-255) to the
// PinOne BLE via BLE HID Feature Report 3.
// Report layout: [reportId=3, bankIndex, v0, v1, v2, v3, v4, v5, v6]
export const sendBleOutputBankReport = async (
  bankIndex: number,
  values: number[]
): Promise<{ success: boolean; error?: string }> => {
  const v = values.slice(0, 7).map(x => x & 0xFF);
  while (v.length < 7) v.push(0);
  console.log(`[BLE] Sending bank ${bankIndex} [${v.join(',')}]`);
  const result = await writeHidOutputReport(
    [BLE_OUTPUT_REPORT_ID, bankIndex & 0xFF, ...v]
  );
  if (result.success) {
    console.log(`[BLE] Bank ${bankIndex} sent`);
  } else {
    console.error('[BLE] sendBleOutputBankReport failed:', result.error);
  }
  return result;
};

const decoder = new StringDecoder('utf-8');

let lineData = '';
const onData = (data: Buffer) => {
  // Append incoming data to the buffer, decoding it to handle encoding issues
  lineData += decoder.write(data);

  // Use a regex to split lines based on CRLF (or just LF)
  const splitString = lineData.split(/\r?\n/);

  // Process complete lines (everything except the last element)
  if (splitString.length > 1) {
    for (let i = 0; i < splitString.length - 1; i++) {
      const completeLine = splitString[i].trim();
      //console.log('RS232 actual Data:', completeLine);

      // Forward the data to the renderer process
      webContents.getAllWebContents().forEach((contents) => {
        contents.send('com-port-data', completeLine); // Send each complete line to the front end
      });
    }

    // Clear the buffer and keep only the last incomplete line segment
    lineData = splitString[splitString.length - 1];
  }
};



// const onData = (data: Buffer) => {
//   console.log('Data received from the board:', data.toString());

//   // Forward the data to the renderer process
//   webContents.getAllWebContents().forEach((contents) => {
//     contents.send('com-port-data', data.toString()); // Send data as a string to the front end
//   });
// };