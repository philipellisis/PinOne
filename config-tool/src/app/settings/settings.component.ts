import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { ComPortData, ConnectionService, MessageType, WifiState, WifiStatus } from '../shared/connection.service';
import { Subscription } from 'rxjs';
import { ADMIN } from '../shared/models';
import { BoardConfiguration } from '../shared/board-configuration';
import { getConflictMessagesForGroup } from '../shared/button-conflicts';

declare const window: any;

@Component({
  selector: 'app-settings',
  templateUrl: './settings.component.html',
  styleUrls: ['./settings.component.scss']
})
export class SettingsComponent implements OnInit, OnDestroy {
  buttonTriggers: number[] = [0, 0, 0, 0];
  buttonTriggerOutputs: number[] = [0, 0, 0, 0];
  nightModeButton: number = 0;
  nightModeToggleOption: number = 0;
  shiftButton: number = 0;
  lightShowAttract: boolean = false;
  lightShowStartTime: number = 0;
  reversePolarity: boolean = false;
  accelerometerEnable: boolean = true;
  plungerEnable: boolean = true;
  disableUSBSuspend: boolean = false;
  bluetoothEnabled: boolean = false;
  debugMode: boolean = false;
  legacySerialDofEnabled: boolean = true;

  // Wi-Fi DOF
  wifiEnabled: boolean = false;
  wifiSsid: string = '';
  // What is typed in the password box. Empty means "keep the saved password" while
  // the network is unchanged, and "open network" once a different network is entered.
  wifiPasswordInput: string = '';
  showWifiPassword: boolean = false;
  artnetUniverse: number = 0;
  artnetFirstChannel: number = 1;
  wifiStatus: WifiStatus | null = null;
  cabinetXmlCopied: boolean = false;
  private wifiStatusTimer: ReturnType<typeof setInterval> | null = null;
  private static readonly WIFI_STATUS_POLL_MS = 2000;

  config: BoardConfiguration | null = null;
  private configSubscription: Subscription | null = null;
  private comPortDataSubscription: Subscription | null = null;
  comPortData: ComPortData | null = null;

  // BLE output test
  bleDeviceStatus: 'unknown' | 'found' | 'not-found' = 'unknown';
  bleTestOutputId: number = 0;
  bleTestValue: number = 255;
  bleTestResult: string = '';
  bleTestBusy: boolean = false;
  outputIdOptions: number[] = Array.from({ length: 63 }, (_, i) => i);

  lightShowOptions: number[] = Array.from({ length: 255 }, (_, i) => i); // 0-254
  buttonOptions: number[] = Array.from({ length: 24 }, (_, i) => i); // 0-24
  nightModeButtonOptions: number[] = Array.from({ length: 32 }, (_, i) => i); // 0-24
  outputOptions: number[] = Array.from({ length: 64 }, (_, i) => i); // 0-63

  constructor(private connectionService: ConnectionService, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    window.electronAPI.enableAdmin(ADMIN.PLUNGER);

    this.configSubscription = this.connectionService.config$.subscribe(config => {
      this.config = config;
      console.log('Received config:', this.config);
      if (this.config) {
        this.buttonTriggers = this.config.solenoidButtonMap;
        this.buttonTriggerOutputs = this.config.solenoidOutputMap;
        if (this.config.nightModeButton == 65) {
          this.nightModeButton = 33;
        } else {
          this.nightModeButton = this.config.nightModeButton % 32;
        }
        this.nightModeToggleOption = this.config.nightModeButton < 32 ? 0 : 1;
        this.shiftButton = this.config.shiftButton;
        this.lightShowAttract = this.config.enableLightShowAttract;
        this.lightShowStartTime = this.config.lightShowTime;
        this.reversePolarity = this.config.reverseButtonOutputPolarity;
        this.accelerometerEnable = this.config.accelerometer;
        this.plungerEnable = this.config.enablePlunger;
        this.disableUSBSuspend = this.config.disableUSBSuspend;
        this.bluetoothEnabled = this.config.bluetoothEnabled;
        this.debugMode = this.config.debug;
        this.legacySerialDofEnabled = this.config.legacySerialDofEnabled;
        this.wifiEnabled = this.config.wifiEnabled;
        this.wifiSsid = this.config.wifiSsid;
        this.wifiPasswordInput = this.config.wifiPassword ?? '';
        this.artnetUniverse = this.config.artnetUniverse;
        this.artnetFirstChannel = this.config.artnetFirstChannel;

        this.cdr.detectChanges();
      }
    });

    this.comPortDataSubscription = this.connectionService.comPortData$.subscribe(data => {
      this.comPortData = data;
      if (!this.comPortData) return;
      if (this.comPortData.type === MessageType.PLUNGER && this.comPortData.plunger !== undefined) {
        this.cdr.detectChanges();
      } else if (this.comPortData.type === MessageType.WIFI && this.comPortData.wifi) {
        this.wifiStatus = this.comPortData.wifi;
        this.cdr.detectChanges();
      } else if (this.comPortData.type === MessageType.RESPONSE && this.comPortData.message === 'S') {
        // Saved: the board has the password now (see markWifiSaved), so clear the box
        this.wifiPasswordInput = '';
        this.cdr.detectChanges();
      }
    });

    // Live Wi-Fi status. A one-shot command, so it also ends the plunger stream above.
    this.pollWifiStatus();
    this.wifiStatusTimer = setInterval(() => this.pollWifiStatus(), SettingsComponent.WIFI_STATUS_POLL_MS);
  }

  private pollWifiStatus(): void {
    if (this.connectionService.getConnectionState().connected) {
      window.electronAPI.enableAdmin(ADMIN.WIFI_STATUS);
    }
  }

  ngOnDestroy(): void {
    if (this.wifiStatusTimer) {
      clearInterval(this.wifiStatusTimer);
      this.wifiStatusTimer = null;
    }
    window.electronAPI.enableAdmin(ADMIN.OFF);
    if (this.comPortDataSubscription) {
      this.comPortDataSubscription.unsubscribe();
      this.comPortDataSubscription = null;
    }
    if (this.configSubscription) {
      this.configSubscription.unsubscribe();
      this.configSubscription = null;
    }
  }

  async scanForBleDevice(): Promise<void> {
    const devices = await window.electronAPI.listBleOutputDevices();
    this.bleDeviceStatus = devices.length > 0 ? 'found' : 'not-found';
    if (devices.length > 0) {
      // Output Report 3 lives in the Keyboard collection — look for usage=6
      const keyboard = devices.find((d: any) => d.usagePage === 0x01 && d.usage === 0x06);
      const ifaceList = devices.map((d: any) =>
        `usagePage=${d.usagePage} usage=${d.usage}`
      ).join(', ');
      this.bleTestResult =
        `Found ${devices.length} interface(s): ${ifaceList}` +
        (keyboard ? ' — gamepad interface (feature report) located ✓' : ' — no gamepad interface found (will try all)');
    } else {
      this.bleTestResult = 'PinOne BLE device not found — ensure the ESP32 is paired and connected via Bluetooth.';
    }
    this.cdr.detectChanges();
  }

  async sendBleOutput(): Promise<void> {
    this.bleTestBusy = true;
    this.bleTestResult = 'Sending…';
    this.cdr.detectChanges();
    const result = await window.electronAPI.sendBleOutputReport(this.bleTestOutputId, this.bleTestValue);
    this.bleTestResult = result.success
      ? `✓ Sent output ${this.bleTestOutputId} = ${this.bleTestValue}`
      : `✗ ${result.error}`;
    this.bleTestBusy = false;
    this.cdr.detectChanges();
  }

  async releaseBleOutput(): Promise<void> {
    this.bleTestBusy = true;
    this.bleTestResult = 'Releasing…';
    this.cdr.detectChanges();
    const result = await window.electronAPI.sendBleOutputReport(this.bleTestOutputId, 0);
    this.bleTestResult = result.success
      ? `✓ Released output ${this.bleTestOutputId} (set to 0)`
      : `✗ ${result.error}`;
    this.bleTestBusy = false;
    this.cdr.detectChanges();
  }

  get nightModeButtonConflicts(): string[] {
    if (!this.config) {
      return [];
    }
    return getConflictMessagesForGroup(this.config, 'nightMode');
  }

  updateConfig(): void {
    if (this.config) {
      // Update the config object with the latest values
      this.config.solenoidButtonMap = this.buttonTriggers;
      this.config.solenoidOutputMap = this.buttonTriggerOutputs;
      this.config.nightModeButton = this.nightModeToggleOption === 0 ? this.nightModeButton : this.nightModeButton + 32;
      this.config.shiftButton = this.shiftButton;
      this.config.enableLightShowAttract = this.lightShowAttract;
      this.config.lightShowTime = this.lightShowStartTime;
      this.config.reverseButtonOutputPolarity = this.reversePolarity;
      this.config.accelerometer = this.accelerometerEnable;
      this.config.enablePlunger = this.plungerEnable;
      this.config.disableUSBSuspend = this.disableUSBSuspend;
      this.config.bluetoothEnabled = this.bluetoothEnabled;
      this.config.debug = this.debugMode;
      this.config.legacySerialDofEnabled = this.legacySerialDofEnabled;
      this.config.wifiEnabled = this.wifiEnabled;
      this.config.wifiSsid = this.wifiSsid;
      this.config.artnetUniverse = this.artnetUniverse;
      this.config.artnetFirstChannel = this.artnetFirstChannel;
      this.syncWifiPassword();

      this.connectionService.setConfig(this.config);
    }
  }

  // ---- Wi-Fi DOF ----

  onWifiSsidChange(): void {
    this.updateConfig();
  }

  onWifiPasswordChange(): void {
    this.updateConfig();
  }

  onArtnetChange(): void {
    this.artnetUniverse = BoardConfiguration.clampInt(this.artnetUniverse, 0, 32767, 0);
    this.artnetFirstChannel = BoardConfiguration.clampInt(this.artnetFirstChannel, 1, 512, 1);
    this.updateConfig();
  }

  // A typed password always replaces the saved one. A blank box keeps it while the
  // network is the one the board has saved, and means an open network otherwise.
  private syncWifiPassword(): void {
    if (!this.config) return;
    if (this.wifiPasswordInput !== '') {
      this.config.wifiPassword = this.wifiPasswordInput;
    } else {
      this.config.wifiPassword = this.wifiSsid === this.config.wifiSsidSaved ? null : '';
    }
  }

  get wifiPasswordPlaceholder(): string {
    if (this.config && this.wifiSsid === this.config.wifiSsidSaved && this.config.wifiPasswordSet) {
      return 'Saved (type to change)';
    }
    return 'Leave blank for an open network';
  }

  get mappedOutputCount(): number {
    return Math.min(63, 512 - this.artnetFirstChannel + 1);
  }

  get lastDmxChannel(): number {
    return this.artnetFirstChannel + this.mappedOutputCount - 1;
  }

  // 'ok' | 'warn' | 'error' | 'off', for styling
  get wifiStatusLevel(): string {
    if (!this.wifiStatus) return 'off';
    switch (this.wifiStatus.state) {
      case WifiState.CONNECTED: return this.wifiStatus.artnet === 2 ? 'warn' : 'ok';
      case WifiState.CONNECTING: return 'warn';
      case WifiState.NETWORK_NOT_FOUND:
      case WifiState.AUTH_FAILED: return 'error';
      default: return 'off';
    }
  }

  get wifiStatusIcon(): string {
    switch (this.wifiStatusLevel) {
      case 'ok': return 'wifi';
      case 'warn': return 'warning';
      default: return 'wifi_off';
    }
  }

  get wifiStatusText(): string {
    const status = this.wifiStatus;
    if (!status) return 'Waiting for the PinOne to report its Wi-Fi status...';
    switch (status.state) {
      case WifiState.DISABLED:
        return 'Wi-Fi is off on the PinOne. Save the config to turn it on.';
      case WifiState.NO_SSID:
        return 'No network saved yet. Enter one and save the config.';
      case WifiState.CONNECTING:
        return 'Connecting...';
      case WifiState.CONNECTED:
        return `Connected. Address ${status.ip}, signal ${status.rssi} dBm (${this.signalQuality(status.rssi)}).`;
      case WifiState.NETWORK_NOT_FOUND:
        return 'Network not found. Check the name, and that it is a 2.4 GHz network (the PinOne can\'t use 5 GHz).';
      case WifiState.AUTH_FAILED:
        return 'The network refused the connection. Check the password.';
      default:
        return '';
    }
  }

  get artnetStatusText(): string {
    const status = this.wifiStatus;
    if (!status || status.state !== WifiState.CONNECTED || !this.config) return '';
    switch (status.artnet) {
      case 1:
        return `Receiving DOF data (ArtNet universe ${this.config.artnetUniverse}).`;
      case 2:
        return `ArtNet is arriving for universe ${status.otherUniverse}, but the PinOne listens on universe ` +
          `${this.config.artnetUniverse}. Make the two match.`;
      default:
        return 'No ArtNet received in the last few seconds. Start a table with DOF to test.';
    }
  }

  private signalQuality(rssi: number): string {
    if (rssi >= -60) return 'good';
    if (rssi >= -70) return 'fair';
    return 'weak';
  }

  get cabinetXmlSnippet(): string {
    const address = this.wifiStatus?.ip || '255.255.255.255';
    return [
      '<ArtNet>',
      '  <Name>PinOne</Name>',
      `  <Universe>${this.artnetUniverse}</Universe>`,
      `  <BroadcastAddress>${address}</BroadcastAddress>`,
      '</ArtNet>',
    ].join('\n');
  }

  async copyCabinetXml(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.cabinetXmlSnippet);
      this.cabinetXmlCopied = true;
      setTimeout(() => {
        this.cabinetXmlCopied = false;
        this.cdr.detectChanges();
      }, 2000);
    } catch (error) {
      console.error('Could not copy to the clipboard:', error);
    }
  }
}
