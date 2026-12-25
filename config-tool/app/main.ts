import { app, BrowserWindow, ipcMain, screen } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import {  connectToBoard, getBoardSerialPorts, enableAdminFunction, getConnectedStatus, getConnectedComPort, setOutputValue, disconnectFromBoard, sendBoardConfiguration, sendBleMap, sendVDFFile, backupConfiguration, restoreConfiguration, uploadBootloader, setSimulationMode, getSimulationMode, saveAdditionalConfig, loadAdditionalConfig, setBootloader, createFirmwareUpdateFiles, resetBoard, listBleOutputDevices, sendBleOutputReport, sendBleOutputBankReport, resetUsbDevices, saveLedLayout, loadLedLayout, sendLedFrames, openCabinetXml, saveCabinetXml} from './api';
import { ADMIN } from './models';

let win: BrowserWindow | null = null;
const args = process.argv.slice(1),
  serve = args.some(val => val === '--serve');

function createWindow(): BrowserWindow {

  const size = screen.getPrimaryDisplay().workAreaSize;

  // Create the browser window.
  win = new BrowserWindow({
    x: 0,
    y: 0,
    width: size.width,
    height: size.height,
    autoHideMenuBar: false,
    webPreferences: {
      nodeIntegration: true,
      preload: path.join(__dirname, 'preload.js'),
      allowRunningInsecureContent: (serve),
      contextIsolation: true,
      
      
      //enableRemoteModule: false,
    },
  });

  if (serve) {
    (async () => {
      try {
        // const debug = await import('electron-debug');
        // debug.default();  // electron-debug has a default export
  
        // const reloader = await import('electron-reloader');
        // reloader(module); // Directly call the function since there's no default export
      } catch (error) {
        console.error('Error loading debug or reloader modules:', error);
      }
    })();
    win.loadURL('http://localhost:4200');
  } else {
    // Path when running electron executable
    let pathIndex = './index.html';

    if (fs.existsSync(path.join(__dirname, '../dist/index.html'))) {
       // Path when running electron in local folder
      pathIndex = '../dist/index.html';
    }

    const url = new URL(path.join('file:', __dirname, pathIndex));
    win.loadURL(url.href);
  }

  // Emitted when the window is closed.
  win.on('closed', () => {
    // Dereference the window object, usually you would store window
    // in an array if your app supports multi windows, this is the time
    // when you should delete the corresponding element.
    win = null;
  });

  return win;
}

const READ_STOP_MS = 250; // node-hid's read notices the close within 50 ms

async function releaseBoard(): Promise<void> {
  try {
    if (await getConnectedStatus()) {
      await enableAdminFunction(ADMIN.OFF);
    }
  } catch (error) {
    console.error('Error turning the board stream off:', error);
  }
  try {
    await disconnectFromBoard();
  } catch (error) {
    console.error('Error disconnecting from the board:', error);
  }
  await new Promise((resolve) => setTimeout(resolve, READ_STOP_MS));
}

try {
  // This method will be called when Electron has finished
  // initialization and is ready to create browser windows.
  // Some APIs can only be used after this event occurs.
  // Added 400 ms to fix the black background issue while using transparent window. More detais at https://github.com/electron/electron/issues/15947
  app.on('ready', () => setTimeout(createWindow, 400));


  // Turn off whatever the board is streaming and release the device before quitting.
  // preventDefault() has to be called before anything is awaited: after that Electron has
  // already gone on quitting. And the device must be closed, with time for its pending
  // read to end, or the read keeps the process running in the background.
  let cleanedUp = false;
  let cleaningUp = false;
  app.on('before-quit', (event) => {
    if (cleanedUp) return;
    event.preventDefault();
    if (cleaningUp) return;
    cleaningUp = true;
    void releaseBoard().finally(() => {
      cleanedUp = true;
      app.quit();
    });
  });

  // Quit when all windows are closed.
  app.on('window-all-closed', () => {
    // On OS X it is common for applications and their menu bar
    // to stay active until the user quits explicitly with Cmd + Q
    console.log('closing windows...');
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('activate', () => {
    // On OS X it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (win === null) {
      createWindow();
    }
  });

  // Handle fetching users via IPC
  ipcMain.handle('connect-to-board', async (event, port: string) => {
    return await connectToBoard(port);
  });
  ipcMain.handle('enable-admin', async (event, admin: ADMIN) => {
    return await enableAdminFunction(admin);
  });
  ipcMain.handle('get-board-serial-ports', async (event, port: string) => {
    return await getBoardSerialPorts();
  });
  ipcMain.handle('get-connected-status', async () => {
    return await getConnectedStatus();
  });
  ipcMain.handle('get-connected-com-port', async () => {
    return await getConnectedComPort();
  });
  ipcMain.handle('set-output-value', async (event, output: number, value: number) => {
    return await setOutputValue(output, value);
  });
  ipcMain.handle('disconnect-from-board', async () => {
    return await disconnectFromBoard();
  });
  ipcMain.handle('send-board-configuration', async (event, config: Uint8Array) => {
    return await sendBoardConfiguration(config);
  });
  ipcMain.handle('send-ble-map', async (event, mapBytes: Uint8Array) => {
    return await sendBleMap(mapBytes);
  });
  ipcMain.handle('send-vdf-file', async (event, tbSteamSettings: string, tbVDFFile: string, bleSettings?: string) => {
    return await sendVDFFile(tbSteamSettings, tbVDFFile, bleSettings);
  });
  ipcMain.handle('backup-configuration', async (event, configurationString: string) => {
    return await backupConfiguration(configurationString);
  });
  ipcMain.handle('restore-configuration', async (event) => {
    return await restoreConfiguration();
  });
  ipcMain.handle('upload-bootloader', async (event, port: string, resetButton: boolean) => {
    return await uploadBootloader(port, resetButton, win);
  });
  ipcMain.handle('set-simulation-mode', async (event, enabled: boolean, version?: number[]) => {
    return await setSimulationMode(enabled, version);
  });
  ipcMain.handle('get-simulation-mode', async () => {
    return await getSimulationMode();
  });
  ipcMain.handle('save-additional-config', async (event, inputNames: string[], outputNames: string[], steamMappings?: { [key: string]: any }, deviceName?: string) => {
    return await saveAdditionalConfig(inputNames, outputNames, steamMappings, deviceName);
  });
  ipcMain.handle('load-additional-config', async () => {
    return await loadAdditionalConfig();
  });
  ipcMain.handle('set-bootloader', async (event, port: string) => {
    return await setBootloader(port);
  });
  ipcMain.handle('create-firmware-update-files', async (event, port: string, xInput: boolean) => {
    return await createFirmwareUpdateFiles(port, xInput);
  });
  ipcMain.handle('list-ble-output-devices', async () => {
    return await listBleOutputDevices();
  });
  ipcMain.handle('send-ble-output-report', async (event, outputId: number, value: number) => {
    return await sendBleOutputReport(outputId, value);
  });
  ipcMain.handle('send-ble-output-bank-report', async (event, bankIndex: number, values: number[]) => {
    return await sendBleOutputBankReport(bankIndex, values);
  });
  ipcMain.handle('reset-board', async (event, port: string) => {
    return await resetBoard(port);
  });
  ipcMain.handle('reset-usb-devices', async () => {
    return await resetUsbDevices();
  });
  ipcMain.handle('save-led-layout', async (event, layout: unknown) => {
    return await saveLedLayout(layout);
  });
  ipcMain.handle('load-led-layout', async () => {
    return await loadLedLayout();
  });
  ipcMain.handle('send-led-frames', async (event, frames: number[][]) => {
    return await sendLedFrames(frames);
  });
  ipcMain.handle('open-cabinet-xml', async () => {
    return await openCabinetXml();
  });
  ipcMain.handle('save-cabinet-xml', async (event, content: string, filePath?: string) => {
    return await saveCabinetXml(content, filePath);
  });

} catch (e) {
  console.error('Error during app initialization', e);
}