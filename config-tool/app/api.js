"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendBleOutputBankReport = exports.sendBleOutputReport = exports.listBleOutputDevices = exports.resetUsbDevices = exports.createFirmwareUpdateFiles = exports.uploadBootloader = exports.resetBoard = exports.sendVDFFile = exports.restoreConfiguration = exports.backupConfiguration = exports.saveCabinetXml = exports.openCabinetXml = exports.sendLedFrames = exports.loadLedLayout = exports.saveLedLayout = exports.loadAdditionalConfig = exports.saveAdditionalConfig = exports.setBootloader = exports.getSimulationMode = exports.setSimulationMode = exports.sendBleMap = exports.sendBoardConfiguration = exports.setOutputValue = exports.getConnectedComPort = exports.enableAdminFunction = exports.getConnectedStatus = exports.getBoardSerialPorts = exports.connectToBoard = exports.disconnectFromBoard = void 0;
const serialport_1 = require("serialport");
const boardFactory_1 = require("./boardFactory");
const simulatedBoard_1 = require("./simulatedBoard");
const hidBoard_1 = require("./hidBoard");
const serialPort_1 = require("./serialPort");
const electron_1 = require("electron");
const string_decoder_1 = require("string_decoder");
const child_process_1 = require("child_process");
const fs = require("fs");
const path = require("path");
const os = require("os");
const HID = require("node-hid");
const pinOneUsbIds_1 = require("./pinOneUsbIds");
// HID report ID of the DOF-compatible output report on the PinOne ESP32
const BLE_OUTPUT_REPORT_ID = 3;
// VID/PID used by the ESP32 BLE device (fixed in firmware, independent of device name)
const BLE_VENDOR_ID = pinOneUsbIds_1.PINONE_VENDOR_ID;
const BLE_PRODUCT_ID = pinOneUsbIds_1.PINONE_BLE_PRODUCT_ID;
let board = boardFactory_1.BoardFactory.createBoard();
const disconnectFromBoard = () => __awaiter(void 0, void 0, void 0, function* () {
    // Also when not open: close() stops the reconnect polling and a reset in progress
    board.close();
});
exports.disconnectFromBoard = disconnectFromBoard;
const connectToBoard = (port) => __awaiter(void 0, void 0, void 0, function* () {
    if (board.isOpen()) {
        board.close();
    }
    let connected = yield board.connect(port);
    board.onData(onData);
    if (connected) {
        return { connected: true };
    }
    else {
        return { connected: false, error: board.getLastError(), unresponsive: board.isUnresponsive() };
    }
});
exports.connectToBoard = connectToBoard;
const getBoardSerialPorts = () => __awaiter(void 0, void 0, void 0, function* () {
    return serialport_1.SerialPort.list();
});
exports.getBoardSerialPorts = getBoardSerialPorts;
const getConnectedStatus = () => __awaiter(void 0, void 0, void 0, function* () {
    return board.isOpen();
});
exports.getConnectedStatus = getConnectedStatus;
const enableAdminFunction = (admin) => __awaiter(void 0, void 0, void 0, function* () {
    yield board.enableAdminFunction(admin);
    console.log('admin function:', admin);
});
exports.enableAdminFunction = enableAdminFunction;
const getConnectedComPort = () => __awaiter(void 0, void 0, void 0, function* () {
    return board.getIdentifier();
});
exports.getConnectedComPort = getConnectedComPort;
const setOutputValue = (output, value) => __awaiter(void 0, void 0, void 0, function* () {
    yield board.sendOutputValue(output, value);
});
exports.setOutputValue = setOutputValue;
const sendBoardConfiguration = (config) => __awaiter(void 0, void 0, void 0, function* () {
    return yield board.sendConfig(config);
});
exports.sendBoardConfiguration = sendBoardConfiguration;
const sendBleMap = (mapBytes) => __awaiter(void 0, void 0, void 0, function* () {
    return yield board.sendBleMap(mapBytes);
});
exports.sendBleMap = sendBleMap;
// version: what the simulated board reports, so it matches the tool that connects to it
const setSimulationMode = (enabled, version) => __awaiter(void 0, void 0, void 0, function* () {
    console.log('Setting simulation mode to:', enabled);
    // Also when not open: close() stops the reconnect polling and a reset in progress
    board.close();
    // Set simulation mode
    boardFactory_1.BoardFactory.setSimulationMode(enabled);
    // Create new board instance
    board = boardFactory_1.BoardFactory.createBoard();
    if (board instanceof simulatedBoard_1.SimulatedBoard && (version === null || version === void 0 ? void 0 : version.length) === 3) {
        board.setSimulatedVersion(version[0], version[1], version[2]);
    }
    return { simulationMode: enabled };
});
exports.setSimulationMode = setSimulationMode;
const getSimulationMode = () => __awaiter(void 0, void 0, void 0, function* () {
    return { simulationMode: boardFactory_1.BoardFactory.getSimulationMode() };
});
exports.getSimulationMode = getSimulationMode;
// Bootloader triggering is always real-hardware serial (esptool needs a real
// COM port), independent of whichever IBoard transport handles admin/config
// traffic. In simulation mode there's no real device to reset, so fake the
// same "bootloader port appeared" response the old SimulatedBoard gave.
const setBootloader = (port) => __awaiter(void 0, void 0, void 0, function* () {
    if (boardFactory_1.BoardFactory.getSimulationMode()) {
        yield new Promise(resolve => setTimeout(resolve, 200));
        return 'SIMULATED_BOOTLOADER';
    }
    return yield (0, serialPort_1.triggerBootloaderReset)(port);
});
exports.setBootloader = setBootloader;
// Helper function to get app data directory
function getAppDataDir() {
    const platform = os.platform();
    let appDataPath;
    if (platform === 'win32') {
        appDataPath = path.join(process.env.APPDATA || '', 'PinOne');
    }
    else if (platform === 'darwin') {
        appDataPath = path.join(os.homedir(), 'Library', 'Application Support', 'PinOne');
    }
    else {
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
function getSettingsPath(fileName) {
    return path.join(getAppDataDir(), boardFactory_1.BoardFactory.getSimulationMode() ? `simulated-${fileName}` : fileName);
}
// Save additional config (input/output names and steam mappings) to local storage
const saveAdditionalConfig = (inputNames, outputNames, steamMappings, deviceName) => __awaiter(void 0, void 0, void 0, function* () {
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
    }
    catch (error) {
        console.error('[API] Error saving additional config:', error);
        return false;
    }
});
exports.saveAdditionalConfig = saveAdditionalConfig;
// Load additional config (input/output names and steam mappings) from local storage
const loadAdditionalConfig = () => __awaiter(void 0, void 0, void 0, function* () {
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
    }
    catch (error) {
        console.error('[API] Error loading additional config:', error);
        return null;
    }
});
exports.loadAdditionalConfig = loadAdditionalConfig;
const ledLayoutPath = () => getSettingsPath('pinone-led-layout.json');
// The addressable LED setup is only used on the PC (tests and Cabinet.xml), so it is kept here
const saveLedLayout = (layout) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        fs.writeFileSync(ledLayoutPath(), JSON.stringify(layout, null, 2), 'utf-8');
        return true;
    }
    catch (error) {
        console.error('[API] Error saving the LED layout:', error);
        return false;
    }
});
exports.saveLedLayout = saveLedLayout;
const loadLedLayout = () => __awaiter(void 0, void 0, void 0, function* () {
    try {
        if (!fs.existsSync(ledLayoutPath()))
            return null;
        return JSON.parse(fs.readFileSync(ledLayoutPath(), 'utf-8'));
    }
    catch (error) {
        console.error('[API] Error loading the LED layout:', error);
        return null;
    }
});
exports.loadLedLayout = loadLedLayout;
const sendLedFrames = (frames) => __awaiter(void 0, void 0, void 0, function* () {
    return yield board.sendLedFrames(frames);
});
exports.sendLedFrames = sendLedFrames;
const cabinetFilters = [{ name: 'DOF cabinet', extensions: ['xml'] }];
// Lets the user pick an existing Cabinet.xml. Resolves null when cancelled.
const openCabinetXml = () => __awaiter(void 0, void 0, void 0, function* () {
    const { filePaths } = yield electron_1.dialog.showOpenDialog({ title: 'Open Cabinet.xml', filters: cabinetFilters, properties: ['openFile'] });
    if (!(filePaths === null || filePaths === void 0 ? void 0 : filePaths.length))
        return null;
    try {
        return { filePath: filePaths[0], content: fs.readFileSync(filePaths[0], 'utf-8') };
    }
    catch (error) {
        return { error: String(error) };
    }
});
exports.openCabinetXml = openCabinetXml;
// Writes a Cabinet.xml, to filePath or to where the user chooses. A file that is replaced
// is kept next to it as a backup. Resolves null when cancelled.
const saveCabinetXml = (content, filePath) => __awaiter(void 0, void 0, void 0, function* () {
    const target = filePath !== null && filePath !== void 0 ? filePath : (yield electron_1.dialog.showSaveDialog({
        title: 'Save Cabinet.xml', defaultPath: 'Cabinet.xml', filters: cabinetFilters,
    })).filePath;
    if (!target)
        return null;
    try {
        let backupPath;
        if (fs.existsSync(target)) {
            const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
            backupPath = `${target}.${stamp}.bak`;
            fs.copyFileSync(target, backupPath);
        }
        fs.writeFileSync(target, content, 'utf-8');
        return { filePath: target, backupPath };
    }
    catch (error) {
        return { error: String(error) };
    }
});
exports.saveCabinetXml = saveCabinetXml;
const backupConfiguration = (configurationString) => __awaiter(void 0, void 0, void 0, function* () {
    const { filePath } = yield electron_1.dialog.showSaveDialog({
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
    }
    catch (error) {
        console.error('Error backing up configuration:', error);
        return false;
    }
});
exports.backupConfiguration = backupConfiguration;
const restoreConfiguration = () => __awaiter(void 0, void 0, void 0, function* () {
    const { filePaths } = yield electron_1.dialog.showOpenDialog({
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
    }
    catch (error) {
        console.error('Error restoring configuration:', error);
        return "false";
    }
});
exports.restoreConfiguration = restoreConfiguration;
const sendVDFFile = (tbSteamSettings, tbVDFFile, bleSettings) => __awaiter(void 0, void 0, void 0, function* () {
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
        const modifiedLines = [];
        // Iterate through each line
        for (const line of lines) {
            // Remove any previously-injected PinOne lines (USB, BT-classic, or BLE)
            const isOldPinOneLine = line.includes(",PinOne Ultra,crc:") || line.includes("PinOne V2") || line.includes("PinOne BLE");
            if (isOldPinOneLine && line.endsWith('"')) {
                modifiedLines.push('"');
            }
            else if (!isOldPinOneLine) {
                modifiedLines.push(line);
            }
            if (line.includes("SDL_GamepadBind")) {
                // USB entry (primary)
                modifiedLines.push(appendString);
                // Same mappings for firmware 3.4.1, which had product ID 0x9208
                modifiedLines.push(appendString.replace(usbMappingId, "0300d335f53900000892000000000000,PinOne Ultra,crc:35d3"));
                // Same mappings for firmware up to 3.4.0, which reported the name "PinOne V2"
                modifiedLines.push(appendString.replace(usbMappingId, "03006481f53900000892000000000000,PinOne V2,crc:8164"));
                // BT-classic entry (same mappings, different GUID crc so Steam treats
                // it as a separate controller profile from the USB entry)
                modifiedLines.push(appendString.replace(usbMappingId, "03004751f53900000892000000000000,PinOne V2,crc:5147"));
                // BLE entry — different GUID prefix and fixed button/axis layout
                if (bleSettings) {
                    modifiedLines.push(bleSettings);
                }
            }
        }
        // Write the modified lines back to the file
        fs.writeFileSync(filePath, modifiedLines.join('\n'), 'utf8');
        return true;
    }
    catch (error) {
        console.error("An error occurred:", error);
        return false;
    }
});
exports.sendVDFFile = sendVDFFile;
function getResourcesPath() {
    return electron_1.app.isPackaged
        ? path.join(process.resourcesPath, 'resources')
        : path.join(__dirname, '..', 'resources');
}
// Path of this platform's esptool, checked to be runnable. Throws if it isn't.
function prepareEsptool() {
    const resourcesPath = getResourcesPath();
    const platform = os.platform();
    const arch = process.arch; // 'arm64' | 'x64' | ...
    let esptoolPath;
    if (platform === 'win32') {
        esptoolPath = path.join(resourcesPath, 'esptool.exe');
    }
    else if (platform === 'darwin') {
        esptoolPath = path.join(resourcesPath, arch === 'arm64' ? 'esptool_mac_arm64' : 'esptool_mac_x64');
    }
    else {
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
        }
        catch (chmodError) {
            console.warn('Could not chmod esptool (continuing):', chmodError);
            try {
                fs.accessSync(esptoolPath, fs.constants.X_OK);
            }
            catch (_a) {
                throw new Error(`esptool is not executable - ${chmodError}`);
            }
        }
        // macOS: strip the Gatekeeper quarantine flag so execFile() isn't killed
        // with SIGKILL ("cannot be opened because the developer cannot be
        // verified"). No-op if the attribute isn't present.
        if (platform === 'darwin') {
            try {
                (0, child_process_1.spawnSync)('/usr/bin/xattr', ['-c', esptoolPath]);
            }
            catch (xattrError) {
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
const resetBoard = (port) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        if (yield board.reset())
            return { success: true };
        const hidError = board.getLastError();
        console.warn('[API] Reset over HID failed, trying the bootloader:', hidError);
        const esptoolPath = prepareEsptool(); // before the board is put in its bootloader
        const bootloaderPort = yield (0, exports.setBootloader)(port);
        if (bootloaderPort === '')
            return { success: false, error: hidError };
        yield executeAvrdude(esptoolPath, [
            '--chip', 'esp32s3',
            '--port', bootloaderPort,
            '--before', 'default-reset',
            '--after', 'hard-reset',
            'read-mac',
        ], undefined, 30000);
        if (yield (0, hidBoard_1.waitForConfigDevice)())
            return { success: true };
        return { success: false, error: 'The board did not come back after the reset' };
    }
    catch (error) {
        console.error('[API] Board reset failed:', error);
        return { success: false, error: String(error) };
    }
});
exports.resetBoard = resetBoard;
const uploadBootloader = (port, resetButton, mainWindow) => __awaiter(void 0, void 0, void 0, function* () {
    let bootloaderPort = port;
    if (!resetButton) {
        // Auto reset: trigger bootloader via 1200 baud, then wait for new port
        bootloaderPort = yield (0, exports.setBootloader)(port);
    }
    if (bootloaderPort === "") {
        return false;
    }
    try {
        const resourcesPath = getResourcesPath();
        const esptoolPath = prepareEsptool();
        const bootloaderBinPath = path.join(resourcesPath, 'PinOne-Ultra.ino.bootloader.bin');
        const partitionsBinPath = path.join(resourcesPath, 'PinOne-Ultra.ino.partitions.bin');
        const bootApp0BinPath = path.join(resourcesPath, 'boot_app0.bin');
        const mainBinPath = path.join(resourcesPath, 'PinOne-Ultra.ino.bin');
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
            '0x0', bootloaderBinPath,
            '0x8000', partitionsBinPath,
            '0xe000', bootApp0BinPath,
            '0x10000', mainBinPath,
        ];
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('firmware-progress', 'Starting firmware update...');
        }
        yield executeAvrdude(esptoolPath, args, mainWindow, 60000);
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('firmware-progress', 'Firmware update completed successfully!');
        }
        return true;
    }
    catch (error) {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('firmware-progress', `Error: ${error}`);
        }
        return false;
    }
});
exports.uploadBootloader = uploadBootloader;
const createFirmwareUpdateFiles = (port, xInput) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const resourcesPath = electron_1.app.isPackaged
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
        let avrdudeExeName;
        if (platform === 'win32') {
            avrdudeExeName = 'avrdude.exe';
        }
        else if (platform === 'darwin') {
            avrdudeExeName = 'avrdude_mac';
        }
        else {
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
            bootloaderPort = yield (0, exports.setBootloader)(port);
            if (bootloaderPort && bootloaderPort !== '') {
                portObtained = true;
            }
        }
        catch (error) {
            console.log('Could not auto-detect bootloader port:', error);
        }
        // Create the script
        let scriptContent;
        let scriptFileName;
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
        }
        else {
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
    }
    catch (error) {
        console.error('Error creating firmware update files:', error);
        return {
            success: false,
            error: String(error)
        };
    }
});
exports.createFirmwareUpdateFiles = createFirmwareUpdateFiles;
// Resets the PinOne's USB device entries in Windows Device Manager by finding
// every device instance with a PinOne USB VID/PID (39F5/92xx, or 0E8F/9207 on
// older boards) and removing it via pnputil. Bluetooth entries are left alone. Windows re-creates the entries fresh the next
// time the device is plugged in. Requires administrator privileges, so the
// actual work runs in an elevated PowerShell process (triggers a UAC prompt)
// while this process waits for it to finish and reads back the result.
const resetUsbDevices = () => __awaiter(void 0, void 0, void 0, function* () {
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
        (0, child_process_1.execFile)('powershell.exe', ['-NoProfile', '-Command', elevateCommand], (error) => {
            try {
                fs.unlinkSync(scriptPath);
            }
            catch (_) { /* ignore */ }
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
                const ids = Array.isArray(parsed.ids) ? parsed.ids : (parsed.ids ? [parsed.ids] : []);
                const errors = Array.isArray(parsed.errors) ? parsed.errors : (parsed.errors ? [parsed.errors] : []);
                resolve({
                    success: !!parsed.success && errors.length === 0,
                    removedCount: ids.length,
                    ids,
                    error: errors.length > 0 ? errors.join('\n') : undefined,
                });
            }
            catch (parseError) {
                resolve({ success: false, error: `Error reading USB reset result: ${parseError}` });
            }
        });
    });
});
exports.resetUsbDevices = resetUsbDevices;
function executeAvrdude(avrdudeExePath, args, mainWindow, timeout = 10000) {
    return new Promise((resolve, reject) => {
        let timedOut = false;
        const timer = setTimeout(() => {
            timedOut = true;
            if (child) {
                child.kill(); // Terminate the process
                reject(new Error('Execution timed out after 10 seconds.'));
            }
        }, timeout);
        const child = (0, child_process_1.execFile)(avrdudeExePath, args, (error, stdout, stderr) => {
            clearTimeout(timer); // Clear the timeout when the process ends
            if (timedOut)
                return; // Ignore any further processing if already timed out
            if (error) {
                console.error(`Error: ${error}`);
                reject(error);
            }
            else {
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
const listBleOutputDevices = () => __awaiter(void 0, void 0, void 0, function* () {
    if (boardFactory_1.BoardFactory.getSimulationMode())
        return []; // leave a real paired board alone
    const all = HID.devices().filter(d => d.vendorId === BLE_VENDOR_ID && d.productId === BLE_PRODUCT_ID);
    console.log('[BLE] All PinOne BLE HID interfaces:', JSON.stringify(all, null, 2));
    return all;
});
exports.listBleOutputDevices = listBleOutputDevices;
// Find the best HID interface to send the feature report to.
// Feature Report 3 is declared inside the Gamepad Application Collection
// (usage=0x05) in the HID descriptor, so Windows exposes it through the
// gamepad interface.  We use HidD_SetFeature() (sendFeatureReport) which
// bypasses class-driver filters, so any interface can be tried.
// Prefer the gamepad interface since that collection owns the report.
function findBleInterfaces() {
    const all = HID.devices().filter(d => d.vendorId === BLE_VENDOR_ID && d.productId === BLE_PRODUCT_ID);
    if (all.length === 0)
        return [];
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
function writeHidOutputReport(reportBytes) {
    return __awaiter(this, void 0, void 0, function* () {
        const candidates = findBleInterfaces();
        if (candidates.length === 0) {
            return {
                success: false,
                error: 'PinOne BLE not found — ensure the ESP32 is paired and connected via Bluetooth.'
            };
        }
        const errors = [];
        for (const dev of candidates) {
            if (!dev.path)
                continue;
            let hid;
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
            }
            catch (err) {
                if (hid) {
                    try {
                        hid.close();
                    }
                    catch (_) { }
                }
                const msg = `usagePage=${dev.usagePage} usage=${dev.usage}: ${String(err)}`;
                console.warn('[BLE] Write failed on interface:', msg);
                errors.push(msg);
            }
        }
        return {
            success: false,
            error: `All PinOne BLE interfaces rejected the write:\n${errors.join('\n')}`
        };
    });
}
// Sends a single-output command (outputId 0-62, value 0-255) to the
// PinOne BLE via BLE HID Feature Report 3.
// Report layout: [reportId=3, 0xFF, outputId, value, 0, 0, 0, 0, 0]
const sendBleOutputReport = (outputId, value) => __awaiter(void 0, void 0, void 0, function* () {
    if (boardFactory_1.BoardFactory.getSimulationMode())
        return { success: false, error: 'Not available in simulation mode.' };
    console.log(`[BLE] Sending single output ${outputId} = ${value}`);
    const result = yield writeHidOutputReport([BLE_OUTPUT_REPORT_ID, 0xFF, outputId & 0xFF, value & 0xFF, 0, 0, 0, 0, 0]);
    if (result.success) {
        console.log(`[BLE] Single output ${outputId} = ${value} sent`);
    }
    else {
        console.error('[BLE] sendBleOutputReport failed:', result.error);
    }
    return result;
});
exports.sendBleOutputReport = sendBleOutputReport;
// Sends a bank output command (bankIndex 0-8, 7 values 0-255) to the
// PinOne BLE via BLE HID Feature Report 3.
// Report layout: [reportId=3, bankIndex, v0, v1, v2, v3, v4, v5, v6]
const sendBleOutputBankReport = (bankIndex, values) => __awaiter(void 0, void 0, void 0, function* () {
    const v = values.slice(0, 7).map(x => x & 0xFF);
    while (v.length < 7)
        v.push(0);
    console.log(`[BLE] Sending bank ${bankIndex} [${v.join(',')}]`);
    const result = yield writeHidOutputReport([BLE_OUTPUT_REPORT_ID, bankIndex & 0xFF, ...v]);
    if (result.success) {
        console.log(`[BLE] Bank ${bankIndex} sent`);
    }
    else {
        console.error('[BLE] sendBleOutputBankReport failed:', result.error);
    }
    return result;
});
exports.sendBleOutputBankReport = sendBleOutputBankReport;
const decoder = new string_decoder_1.StringDecoder('utf-8');
let lineData = '';
const onData = (data) => {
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
            electron_1.webContents.getAllWebContents().forEach((contents) => {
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
//# sourceMappingURL=api.js.map