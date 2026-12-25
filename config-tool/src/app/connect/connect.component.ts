import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button'; // Import MatButtonModule if using mat-button
import { ADMIN } from '../shared/models';
import { MatDialog } from '@angular/material/dialog';
import { GenericDialogComponent } from '../generic-dialog/generic-dialog.component'; // Import the generic dialog
import { FirmwareProgressDialogComponent } from '../firmware-progress-dialog/firmware-progress-dialog.component';
import { ComPortData, ConnectionService, MessageType } from '../shared/connection.service' // Import the service
import { Subscription } from 'rxjs';
import { BoardConfiguration } from '../shared/board-configuration';
import { Router } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { DebugMessagesService } from '../shared/debug-messages.service';

declare const window: any;

// Must match app/pinOneUsbIds.ts (PINONE_VENDOR_ID_HEX / PINONE_USB_PRODUCT_IDS_HEX)
// in the main process. serialport reports these as hex strings (e.g. "39F5").
const PINONE_VENDOR_ID_HEX = '39F5';
const PINONE_USB_PRODUCT_IDS_HEX = ['920A', '9209', '9208'];

interface ComPort {
  path: string;
  manufacturer?: string;
  serialNumber?: string;
  pnpId?: string;
  locationId?: string;
  friendlyName?: string;
  vendorId?: string;
  productId?: string;
}

interface Connection {
  connected: boolean;
  error?: string;
  // The board is there but didn't answer, so resetting it can help
  unresponsive?: boolean;
}

@Component({
  selector: 'app-connect',
  standalone: true,
  imports: [CommonModule, MatFormFieldModule, MatSelectModule, MatButtonModule, MatIconModule, MatSlideToggleModule, MatTooltipModule],
  templateUrl: './connect.component.html',
  styleUrl: './connect.component.scss'
})
export class ConnectComponent implements OnInit, OnDestroy {
  private version = [4, 0, 0];
  private comPortDataSubscription: Subscription | null = null;
  private configSubscription: Subscription | null = null;
  private removeComPortDataListener: (() => void) | null = null;
  private checkingConnection = false;
  private versionMismatchShown = false;
  private additionalConfigLoaded = false;
  config: BoardConfiguration | null = null;
  comPorts: ComPort[] = [];
  selectedPort: string = 'Auto';
  isConnected: boolean = false;
  // true while a config save is running; keeps Save Config disabled so a second
  // click can't start another transfer that mixes its reports into the first
  isSaving: boolean = false;
  // true while connecting (or resetting the board to connect), which can take several seconds
  isConnecting: boolean = false;
  comPortData: ComPortData | null = null;
  softwareVersion: string = '4.0.0';
  boardVersion: string = 'N/A';

  constructor(private router: Router, private dialog: MatDialog, private connectionService: ConnectionService, private debugMessagesService: DebugMessagesService) {

  }

  get simulated(): boolean {
    return this.connectionService.simulated;
  }

  // Switches between a real PinOne and a simulated one. Only offered while not connected.
  // It is off again the next time the tool starts.
  async setSimulated(enabled: boolean) {
    this.isConnecting = true; // no connecting until the board has been switched
    try {
      const result = await window.electronAPI.setSimulationMode(enabled, this.version);
      this.connectionService.simulated = result.simulationMode;
      this.connectionService.clearConfig();
      this.selectedPort = 'Auto';
      this.updatePort();
    } catch (error) {
      console.error('Error changing simulation mode:', error);
    } finally {
      this.isConnecting = false;
    }
  }

  ngOnInit(): void {
    console.log('[ConnectComponent] ngOnInit called');
    // Already on when the tool was started with PINONE_SIMULATE
    window.electronAPI?.getSimulationMode?.().then((result: { simulationMode: boolean }) => {
      this.connectionService.simulated = result.simulationMode;
    }).catch((error: unknown) => {
      console.error('Error getting simulation mode:', error);
    });
    if (this.isConnected === false) {
      //redirect to home page
      this.router.navigate(['/home']).catch((error) => {
        console.error('Navigation error:', error);
      });
    }
    setInterval(() => {
      if (this.isConnected === false) {
        this.getComPorts().catch((error) => {
          console.error('Error checking connection:', error);
        });
      }
    }, 1000);

    //void this.getComPorts();
    // Set up COM port data listener and store the cleanup function (only if not already set up)
    if (!this.removeComPortDataListener) {
      this.removeComPortDataListener = window.electronAPI.onComPortData((event: any, data: string) => {
        //console.log('Data from COM port:', data);
        this.connectionService.updateComPortData(data);
      });
    }

    // Only subscribe if not already subscribed
    if (!this.comPortDataSubscription) {
      this.comPortDataSubscription = this.connectionService.comPortData$.subscribe(data => {
        this.comPortData = data;
        if (this.comPortData && this.comPortData.type == MessageType.RESPONSE && this.comPortData.message == 'S') {
          console.log('Config received by board');
          // The board now holds the Wi-Fi network and any new password just sent
          this.config?.markWifiSaved();
          this.openMessageDialog('Config Saved', 'Configuration Saved');
        }
        if (this.comPortData && this.comPortData.type == MessageType.VERSION && this.comPortData.version) {
          // Update board version display
          this.boardVersion = `${this.comPortData.version[0]}.${this.comPortData.version[1]}.${this.comPortData.version[2]}`;

          // Check for version mismatch
          if (this.comPortData.version[0] != this.version[0] || this.comPortData.version[1] != this.version[1] || this.comPortData.version[2] != this.version[2]) {
            // Only show version mismatch dialog once per connection
            if (!this.versionMismatchShown) {
              console.log('Version mismatch detected');
              this.versionMismatchShown = true;
              this.openErrorDialog(`Version mismatch. Expected ${this.version[0]}.${this.version[1]}.${this.version[2]} but received ${this.comPortData.version[0]}.${this.comPortData.version[1]}.${this.comPortData.version[2]} Please update the firmware of your PinOne board using the "Update Firmware" buttons.`, 'Version Mismatch');
            }
          }
        }
      });
    }

    if (!this.configSubscription) {
      this.configSubscription = this.connectionService.config$.subscribe(
        (config) => {
          this.config = config;
          console.log('Received config:', this.config);

          // Load additional config (custom names and steam mappings) from local storage - only once per connection
          if (this.config && !this.additionalConfigLoaded) {
            this.additionalConfigLoaded = true;
            // Use void operator to handle async without returning Promise
            void (async () => {
              try {
                const additionalConfig = await window.electronAPI.loadAdditionalConfig();
                if (additionalConfig && additionalConfig.inputNames && additionalConfig.outputNames) {
                  console.log('Loading custom names and steam mappings from local storage');
                  this.config!.inputNames = additionalConfig.inputNames;
                  this.config!.outputNames = additionalConfig.outputNames;
                  // The Bluetooth button map and device name come from the board; the
                  // local file only supplies entries the board doesn't store (sticks, Guide).
                  if (additionalConfig.steamMappings) {
                    this.config!.steamMappings = { ...additionalConfig.steamMappings, ...this.config!.steamMappings };
                  }
                  this.connectionService.setConfig(this.config!);
                }
              } catch (error) {
                console.error('Error loading additional config:', error);
              }
            })();
          }
        }
      );
    }

  }

  updatePort() {
    console.log('Selected port:', this.selectedPort);
    this.connectionService.setConnectionState(this.isConnected, this.selectedPort, this.comPorts.map(port => port.path));
  }

  async checkConnection() {
    const connected = <boolean>await window.electronAPI.getConnectedStatus()
    this.connectionService.setConnectionState(connected, this.selectedPort, this.comPorts.map(port => port.path))
    if (connected) {
      this.isConnected = true;
    } else {
      this.isConnected = false;
      this.router.navigate(['/home']).catch((error) => {
        console.error('Navigation error:', error);
      });
    }
  }

  ngOnDestroy(): void {
    console.log('[ConnectComponent] ngOnDestroy called - cleaning up subscriptions');
    // Unsubscribe when the component is destroyed
    if (this.comPortDataSubscription) {
      this.comPortDataSubscription.unsubscribe();
      this.comPortDataSubscription = null;
    }
    if (this.configSubscription) {
      this.configSubscription.unsubscribe();
      this.configSubscription = null;
    }
    // Remove the IPC event listener
    if (this.removeComPortDataListener) {
      this.removeComPortDataListener();
      this.removeComPortDataListener = null;
    }
  }

  openErrorDialog(errorMessage: string, title: string): void {
    this.dialog.open(GenericDialogComponent, {
      data: {
        title: title,
        message: errorMessage,
      },
    });
  }
  openMessageDialog(errorMessage: string, title: string): void {
    this.dialog.open(GenericDialogComponent, {
      data: {
        title: title,
        message: errorMessage,
      },
    });
  }

  async onBackup() {
    const saved = await window.electronAPI.backupConfiguration(JSON.stringify(this.config, null, 2));
    if (saved) {
      console.log('Configuration saved');
      this.openMessageDialog('Configuration saved', 'Success');
    } else {
      console.error('Error saving configuration');
      this.openErrorDialog('Error saving configuration', 'Error');
    }
  }

  async onRestore() {
    try {
      const configurationString = <string>await window.electronAPI.restoreConfiguration();
      if (configurationString == "false") {
        this.openErrorDialog('Error restoring configuration', 'Error');
        return;
      }
      // fromBackup migrates files from the original PinOne tool and fills in defaults
      const boardConfig = BoardConfiguration.fromBackup(JSON.parse(configurationString));

      this.connectionService.setConfig(boardConfig);
      console.log('Configuration restored');
      this.openMessageDialog('Configuration restored. You must click "Save Config" for the changes to take effect.', 'Success');
    } catch (error) {
      console.error('Error restoring configuration:', error);
      this.openErrorDialog('Error restoring configuration', 'Error');
    }

  }

  // Ports actually belonging to the PinOne board, for display in the COM
  // port dropdown. comPorts itself stays unfiltered (every port on the
  // system) because home.component.ts's manual-reset flow needs to see the
  // bootloader's port too, which enumerates under a different VID/PID.
  get pinOnePorts(): ComPort[] {
    return this.comPorts.filter(port =>
      port.vendorId?.toUpperCase() === PINONE_VENDOR_ID_HEX &&
      PINONE_USB_PRODUCT_IDS_HEX.includes(port.productId?.toUpperCase() ?? '')
    );
  }

  async getComPorts() {
    if (window && window.electronAPI && window.electronAPI.getBoardSerialPorts) {
      try {
        const ports: ComPort[] = await window.electronAPI.getBoardSerialPorts();
        //console.log(ports)
        this.comPorts = ports;
        this.connectionService.setConnectionState(this.isConnected, this.selectedPort, this.comPorts.map(port => port.path))
      } catch (error) {
        console.error('Error getting COM ports:', error);
      }
    }
  }

  // macOS gates raw HID access to devices it considers keyboard-capable
  // (this board can act as one in keyboard mode) behind the Input Monitoring
  // privacy permission. hidapi surfaces a denial as IOKit error 0xE00002E2
  // ("not permitted") rather than a normal open failure, and unsigned/dev
  // Electron builds don't trigger the OS permission prompt automatically,
  // so the user has to grant it by hand the first time.
  private getConnectErrorMessage(error?: string): string {
    const uaPlatform = (navigator as unknown as { userAgentData?: { platform?: string } }).userAgentData?.platform;
    const isMac = /mac/i.test(navigator.platform || uaPlatform || '');
    if (isMac && error && /not permitted|0xE00002E2/i.test(error)) {
      return 'macOS is blocking access to the PinOne board. Open System Settings > Privacy & Security > Input Monitoring, enable this app in the list (adding it with "+" if it is not there), then quit and reopen the app and try connecting again.';
    }
    return 'Unable to connect to the board. Please check the connection and try again. If you have the x-input firmware installed, you will not be able to connect until you load the normal firmware onto the PinOne board';
  }

  async connectToBoard(offerReset = true) {
    this.isConnecting = true;
    try {
      console.log('[ConnectComponent] Connecting to board...');
      // Reset flags for new connection
      this.versionMismatchShown = false;
      this.additionalConfigLoaded = false;

      const connected = <Connection>await window.electronAPI.connectToBoard(this.selectedPort);
      console.log('[ConnectComponent] Connected to board:', connected);
      this.connectionService.setConnectionState(connected.connected, this.selectedPort, this.comPorts.map(port => port.path))
      this.isConnected = connected.connected;
      if (this.isConnected) {
        console.log('Enabling admin mode');
        await window.electronAPI.enableAdmin(ADMIN.GET_VERSION);
        await window.electronAPI.enableAdmin(ADMIN.SEND_CONFIG);
        // check if connected every 5 seconds
        if (!this.checkingConnection) {
          setInterval(() => {
            this.checkConnection().catch((error) => {
              console.error('Error checking connection:', error);
            });
          }, 5000);
        }
        this.checkingConnection = true;
      } else {
        console.error('Error connecting to board:', connected.error || this.isConnected);
        if (connected.unresponsive && offerReset && await this.confirmBoardReset()) {
          const result = await window.electronAPI.resetBoard(this.selectedPort);
          if (result.success) {
            await this.connectToBoard(false);
          } else {
            console.error('Error resetting board:', result.error);
            this.openErrorDialog('The PinOne could not be reset. Please unplug it, plug it back in and try again.', 'Reset Failed');
          }
          return;
        }
        if (connected.unresponsive && offerReset) return; // reset declined, the problem was already shown
        this.openErrorDialog(this.getConnectErrorMessage(connected.error), 'Connection Error');
      }
    } catch (error) {
      console.error('Error connecting to board:', error);
    } finally {
      this.isConnecting = false;
    }
  }

  private async confirmBoardReset(): Promise<boolean> {
    const confirmRef = this.dialog.open(GenericDialogComponent, {
      data: {
        title: 'PinOne Not Responding',
        message: 'The PinOne was found but is not answering the config tool. Resetting it usually fixes this. ' +
          'Buttons and outputs stop working for a few seconds while it restarts, so close any running game first. Click OK to reset the board and connect again.',
        showCancel: true,
      },
    });
    return !!(await confirmRef.afterClosed().toPromise());
  }

  async sendConfiguration() {
    if (this.config && !this.isSaving) {
      // Send main configuration to the board (without custom names). Success is
      // reported by the board's R,S reply (see the comPortData subscription).
      this.isSaving = true;
      let saved = false;
      try {
        saved = await window.electronAPI.sendBoardConfiguration(this.config.toConfigBytes());
      } catch (error) {
        console.error('Error sending configuration:', error);
      } finally {
        this.isSaving = false;
      }
      if (!saved) {
        this.openErrorDialog('The PinOne did not accept the configuration, so nothing was changed on the board. ' +
          'Close any software that talks to the PinOne (DOF, pinball frontends or tables) and click "Save Config" again.', 'Save Failed');
      }

      // Save additional config (custom names and steam mappings) to local storage
      try {
        await window.electronAPI.saveAdditionalConfig(this.config.inputNames, this.config.outputNames, this.config.steamMappings, this.config.deviceName);
        console.log('Custom names, steam mappings, and device name saved to local storage');
      } catch (error) {
        console.error('Error saving custom names and steam mappings:', error);
      }
    }
  }

  async updateFirmware(xInput: boolean, resetButton: boolean) {
    // Open progress dialog before starting firmware update
    const progressDialogRef = this.dialog.open(FirmwareProgressDialogComponent, {
      data: {
        title: xInput ? 'Updating XInput Firmware' : 'Updating Standard Firmware'
      },
      disableClose: true,
      width: '700px'
    });

    const saved = await window.electronAPI.uploadBootloader(this.selectedPort, resetButton, xInput);

    // Wait a moment to let final messages appear
    await new Promise(resolve => setTimeout(resolve, 500));

    // Close progress dialog after completion
    progressDialogRef.close();

    if (saved) {
      console.log('Configuration saved');
      this.openMessageDialog('Firmware updated', 'Success');
    } else {
      console.error('Error saving configuration');
      this.openErrorDialog('Error updating firmware. If you need help, you can find useful information for updating firmware here: https://pinball-docs.clevelandsoftwaredesign.com/docs/PinOne/Configuring/#updating-firmware', 'Error');
    }
  }

  async disconnectFromBoard() {
    console.log('[ConnectComponent] Disconnecting from board...');
    window.electronAPI.enableAdmin(ADMIN.OFF);
    await window.electronAPI.disconnectFromBoard();
    this.isConnected = false;
    // Reset flags for next connection
    this.versionMismatchShown = false;
    this.additionalConfigLoaded = false;
    this.boardVersion = 'N/A';
    this.connectionService.setConnectionState(false, this.selectedPort, this.comPorts.map(port => port.path));
    console.log('[ConnectComponent] Navigating to /home');
    this.router.navigate(['/home']).catch((error) => {
      console.error('Navigation error:', error);
    });
  }

  toggleDebugMessages(): void {
    this.debugMessagesService.toggleVisibility();
  }
}
