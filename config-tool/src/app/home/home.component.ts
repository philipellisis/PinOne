import { Component, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { ConnectionService } from '../shared/connection.service';
import { Subscription } from 'rxjs';
import { BoardConfiguration } from '../shared/board-configuration';
import { MatDialog, MatDialogRef, MatDialogState } from '@angular/material/dialog';
import { GenericDialogComponent } from '../generic-dialog/generic-dialog.component';
import { FirmwareProgressDialogComponent } from '../firmware-progress-dialog/firmware-progress-dialog.component';
import { ConfigurationPreset, CONFIGURATION_PRESETS } from './presets';

declare const window: any;

@Component({
  selector: 'app-home',
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.scss']
})

export class HomeComponent implements OnInit, OnDestroy {
  isConnected = false;
  loading = false;
  selectedPort: string = 'Auto';
  ports: string[] = [];
  dialogRef: MatDialogRef<GenericDialogComponent> | null = null;
  config: BoardConfiguration | null = null;
  readonly presets = CONFIGURATION_PRESETS;
  private configSubscription: Subscription | null = null;
  private configConnectionSubscription: Subscription | null = null;
  constructor(private router: Router, private connectionService: ConnectionService, private dialog: MatDialog) { }

  get simulated(): boolean {
    return this.connectionService.simulated;
  }

  ngOnInit(): void {
    this.configConnectionSubscription = this.connectionService.isConnected$.subscribe(connection => {
      this.isConnected = connection.connected;
      this.selectedPort = connection.comPort;
      this.ports = connection.ports;
    });
    this.configSubscription = this.connectionService.config$.subscribe(config => {
      this.config = config;
    });
  }

  ngOnDestroy(): void {

    if (this.configConnectionSubscription) {
      this.configConnectionSubscription.unsubscribe();
      this.configConnectionSubscription = null;
    }
    if (this.configSubscription) {
      this.configSubscription.unsubscribe();
      this.configSubscription = null;
    }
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
      const deserializedConfig = JSON.parse(configurationString);
      console.log('Configuration raw parsed:', deserializedConfig);
      const boardConfig = BoardConfiguration.fromBackup(deserializedConfig);
      this.connectionService.setConfig(boardConfig);
      console.log('Configuration restored');
      this.openMessageDialog('Configuration restored. You must click "Save Config" for the changes to take effect.', 'Success');
    } catch (error) {
      console.error('Error restoring configuration:', error);
      this.openErrorDialog('Error restoring configuration', 'Error');
    }

  }

  onRestoreDefault() {
    const defaultConfig = new BoardConfiguration();

    try {
      const deserializedConfig = defaultConfig
      console.log('Configuration raw parsed:', deserializedConfig);
      const boardConfig = Object.assign(new BoardConfiguration(), deserializedConfig);
      this.connectionService.setConfig(boardConfig);
      console.log('Configuration restored');
      this.openMessageDialog('Configuration restored. You must click "Save Config" for the changes to take effect.', 'Success');
    } catch (error) {
      console.error('Error restoring configuration:', error);
      this.openErrorDialog('Error restoring configuration', 'Error');
    }

  }

  /**
   * Applies a preset configuration by merging it into the current configuration.
   * Uses shallow merge to preserve all unlisted fields from the current config.
   */
  applyPreset(preset: ConfigurationPreset): void {
    if (!this.config) {
      this.openErrorDialog('No configuration loaded. Please connect to device first.', 'Error');
      return;
    }

    try {
      // Create new config with current values
      const newConfig = new BoardConfiguration();
      newConfig.copyValues(this.config);

      // Apply preset using shallow merge (preserves unlisted fields)
      // Cloned, so later edits don't change the preset itself
      Object.assign(newConfig, structuredClone(preset.config));
      for (const [event, input] of Object.entries(preset.events ?? {})) {
        for (const events of newConfig.eventButtons) {
          events[Number(event)] = input;
        }
      }

      // Update service
      this.connectionService.setConfig(newConfig);

      console.log('Preset applied:', preset.id);
      this.openMessageDialog(
        `Preset "${preset.name}" applied. You must click "Save Config" for the changes to take effect.`,
        'Success'
      );
    } catch (error) {
      console.error('Error applying preset:', error);
      this.openErrorDialog(`Error applying preset: ${preset.name}`, 'Error');
    }
  }

  async updateFirmware(resetButton: boolean) {
    this.loading = true;
    if (resetButton) {
      const currentPorts = this.ports.slice();
      this.openMessageDialog('Press Reset Button', 'Press reset button, dialog will close when ready');
      let newPortFound = false;
      while (newPortFound === false && this.dialogRef && this.dialogRef.getState() === MatDialogState.OPEN ) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        console.log('Checking for new ports. active ports:');
        for (const port of this.ports) {
          console.log('Checking port:', port);
          if (!currentPorts.includes(port)) {
            newPortFound = true;
            break;
          }
        }
      }
      if (this.dialogRef && this.dialogRef.getState() === MatDialogState.OPEN) {
        for (const port of this.ports) {
          if (!currentPorts.includes(port)) {
            this.selectedPort = port;
            break;
          }
        }
      }
      this.dialog.closeAll();
    }

    const progressDialogRef = this.dialog.open(FirmwareProgressDialogComponent, {
      data: {
        title: 'Updating Firmware'
      },
      disableClose: true,
      width: '700px'
    });

    const saved = await window.electronAPI.uploadBootloader(this.selectedPort, resetButton);
    this.loading = false;

    await new Promise(resolve => setTimeout(resolve, 500));
    progressDialogRef.close();

    if (saved) {
      console.log('Firmware updated');
      this.openMessageDialog('Firmware updated successfully! It is recommended to restore the PinOne to default values after a firmware upgrade to ensure all new features are set properly. You can do this by connecting to your device and clicking "Restore Configuration to Defaults".', 'Firmware Update Complete');
    } else {
      console.error('Error updating firmware');
      this.openErrorDialog('Error updating firmware. If you need help, you can find useful information for updating firmware here: https://pinball-docs.clevelandsoftwaredesign.com/docs/PinOne/Configuring/#updating-firmware', 'Error');
    }
  }

  openErrorDialog(errorMessage: string, title: string): void {
    this.dialogRef = this.dialog.open(GenericDialogComponent, {
      data: {
        title: title,
        message: errorMessage,
      },
    });
  }
  openMessageDialog(errorMessage: string, title: string): void {
    this.dialogRef = this.dialog.open(GenericDialogComponent, {
      data: {
        title: title,
        message: errorMessage,
      },
    });
  }

  async enterBootloaderMode() {
    this.loading = true;
    try {
      const bootloaderPort = await window.electronAPI.setBootloader(this.selectedPort);
      this.loading = false;
      if (bootloaderPort && bootloaderPort !== "") {
        this.openMessageDialog(
          `Bootloader mode activated. Device is now in bootloader mode on port: ${bootloaderPort}\n\nYou can now run esptool manually using this port.`,
          'Bootloader Ready'
        );
      } else {
        this.openErrorDialog('Failed to enter bootloader mode. Make sure the device is connected.', 'Error');
      }
    } catch (error) {
      this.loading = false;
      console.error('Error entering bootloader mode:', error);
      this.openErrorDialog('Error entering bootloader mode: ' + String(error), 'Error');
    }
  }

  async createFirmwareUpdateFiles(xInput: boolean) {
    this.loading = true;
    try {
      const result = await window.electronAPI.createFirmwareUpdateFiles(this.selectedPort, xInput);
      this.loading = false;

      if (result.success) {
        const firmwareType = xInput ? 'XInput' : 'Standard';
        let message = `${firmwareType} firmware update files have been created at:\n\n${result.outputDir}\n\n`;
        message += `Script file: ${result.scriptFileName}\n\n`;

        if (result.portObtained) {
          message += `The bootloader port (${result.bootloaderPort}) has been automatically configured in the script.\n\n`;
          message += `To update the firmware, first set the PinOne into bootloader mode by pressing the reset button or clicking the button to "enter bootloader mode", then navigate to the folder above and run the script.`;
        } else {
          message += `IMPORTANT: The bootloader port could not be automatically detected.\n\n`;
          message += `Before running the script, you must:\n`;
          message += `1. Press the reset button on your PinOne board\n`;
          message += `2. Find the new COM port that appears\n`;
          message += `3. Edit the script and replace the placeholder port with your actual port\n\n`;
          message += `Then run the script to update the firmware.`;
        }

        this.openMessageDialog(message, 'Firmware Update Files Created');
      } else {
        this.openErrorDialog('Failed to create firmware update files: ' + (result.error || 'Unknown error'), 'Error');
      }
    } catch (error) {
      this.loading = false;
      console.error('Error creating firmware update files:', error);
      this.openErrorDialog('Error creating firmware update files: ' + String(error), 'Error');
    }
  }

  async resetBoard() {
    const confirmRef = this.dialog.open(GenericDialogComponent, {
      data: {
        title: 'Reset Board',
        message: 'This restarts the PinOne. Buttons and outputs stop working for a few seconds, and any changes you have not saved to the board are lost. Click OK to continue.',
        showCancel: true,
      },
    });
    if (!await confirmRef.afterClosed().toPromise()) {
      return;
    }

    this.loading = true;
    try {
      const result = await window.electronAPI.resetBoard(this.selectedPort);
      if (result.success) {
        this.openMessageDialog('The PinOne has been reset. Click Connect to reconnect to it.', 'Reset Complete');
      } else {
        console.error('Error resetting board:', result.error);
        this.openErrorDialog('The PinOne could not be reset. Please unplug it and plug it back in.', 'Reset Failed');
      }
    } catch (error) {
      console.error('Error resetting board:', error);
      this.openErrorDialog('Error resetting board: ' + String(error), 'Error');
    } finally {
      this.loading = false;
    }
  }

  async resetUsbDevice() {
    const confirmRef = this.dialog.open(GenericDialogComponent, {
      data: {
        title: 'Unplug the PinOne First',
        message: 'This will reset the PinOne\'s USB device entries in Windows, which can fix issues with the gamepad or keyboard buttons not working correctly.\n\nPlease unplug the PinOne from your computer now. Once it is unplugged, click OK to continue. You will be prompted for administrator approval.',
        showCancel: true,
      },
    });

    const confirmed = await confirmRef.afterClosed().toPromise();
    if (!confirmed) {
      return;
    }

    this.loading = true;
    try {
      const result = await window.electronAPI.resetUsbDevices();
      this.loading = false;

      if (result.success) {
        const count = result.removedCount || 0;
        const message = count > 0
          ? `Successfully reset ${count} PinOne USB device ${count === 1 ? 'entry' : 'entries'}. Plug the PinOne back in and Windows will reinstall the device fresh.`
          : 'No PinOne USB device entries were found to reset. You can plug the PinOne back in.';
        this.openMessageDialog(message, 'USB Reset Complete');
      } else {
        this.openErrorDialog('Error resetting USB devices: ' + (result.error || 'Unknown error'), 'Error');
      }
    } catch (error) {
      this.loading = false;
      console.error('Error resetting USB devices:', error);
      this.openErrorDialog('Error resetting USB devices: ' + String(error), 'Error');
    }
  }

}
