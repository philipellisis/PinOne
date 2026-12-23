import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { FormsModule } from '@angular/forms';
import { MatInputModule } from '@angular/material/input';
import { ComPortData, ConnectionService } from '../shared/connection.service';
import { Subscription } from 'rxjs';
import { ADMIN } from '../shared/models';
import { BoardConfiguration } from '../shared/board-configuration';
import { getConflictMessagesForGroup } from '../shared/button-conflicts';
import { getTVBrandNames, getBrandDetails, TvBrandConfig, IRProtocol } from './ir-config-definitions';

declare const window: any;


@Component({
  selector: 'app-ir-config',
  standalone: true,
  imports: [
    CommonModule,
    MatSelectModule,
    MatFormFieldModule,
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatTooltipModule,
    FormsModule,
    MatInputModule
  ],
  templateUrl: './ir-config.component.html',
  styleUrl: './ir-config.component.scss'
})
export class IrConfigComponent implements OnInit, OnDestroy {
  constructor(private connectionService: ConnectionService, private cdr: ChangeDetectorRef) {}
  config: BoardConfiguration | null = null;
  private configSubscription: Subscription | null = null;
  private comPortDataSubscription: Subscription | null = null;
  comPortData: ComPortData | null = null;

  // TV brand selection
  availableBrands: string[] = getTVBrandNames();
  selectedBrand: string = 'None';
  selectedBrandDetails: TvBrandConfig | undefined;

  // IR Output pin selection (pins 0-62, or 255 for disabled)
  availablePins: number[] = Array.from({ length: 15 }, (_, i) => i); // 0 to 62
  availableButtons: number[] = Array.from({ length: 32 }, (_, i) => i); // 0 to 62
  selectedButton: number = 0;
  selectedPin: number = 255; // Default to disabled

  // Manual IR code entry fields
  manualProtocol: number = 0;
  manualCodeHex: string = '00000000';
  manualBits: number = 32;

  // PiBeam / IR receiver capture -> hex code converter
  converterProtocol: 'nec' | 'samsung' = 'nec';
  converterAddress: string = '';
  converterData: string = '';

  ngOnInit(): void {
    window.electronAPI.enableAdmin(ADMIN.OFF);

    this.configSubscription = this.connectionService.config$.subscribe(config => {
      this.config = config;
      console.log('Received config:', this.config);
      if (this.config) {
        // Load the current IR output pin
        this.selectedPin = this.config.irOutputPin;
        this.selectedButton = this.config.irButton;

        // Try to determine which brand is currently configured
        this.detectCurrentBrand();

        this.cdr.detectChanges();
      }
    });

    this.comPortDataSubscription = this.connectionService.comPortData$.subscribe(data => {
      this.comPortData = data;
      if (
        this.comPortData
      ) {
        this.cdr.detectChanges();
      }
    });
  }

  ngOnDestroy(): void {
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

  /**
   * Detects the currently configured brand by comparing IR protocol and code
   */
  detectCurrentBrand(): void {
    if (!this.config) {
      this.selectedBrand = 'None';
      this.selectedBrandDetails = getBrandDetails('None');
      this.manualProtocol = 0;
      this.manualCodeHex = '00000000';
      this.manualBits = 32;
      return;
    }

    // Always populate manual fields from config
    this.manualProtocol = this.config.irProtocol;
    this.manualCodeHex = this.config.irCode.toString(16).toUpperCase().padStart(8, '0');
    this.manualBits = this.config.irBits;

    // Check if IR is disabled (protocol = 0)
    if (this.config.irProtocol === (IRProtocol.NONE as number)) {
      this.selectedBrand = 'None';
      this.selectedBrandDetails = getBrandDetails('None');
      return;
    }

    // Try to match the current IR settings with one of our brand definitions
    for (const brandName of this.availableBrands) {
      if (brandName === 'Custom' || brandName === 'None') continue; // Skip Custom and None in matching
      const brandConfig = getBrandDetails(brandName);
      if (brandConfig &&
          (brandConfig.protocol as number) === this.config.irProtocol &&
          brandConfig.code === this.config.irCode &&
          brandConfig.bits === this.config.irBits) {
        this.selectedBrand = brandName;
        this.selectedBrandDetails = brandConfig;
        return;
      }
    }

    // If no match found, we have custom settings - show as "Custom"
    this.selectedBrand = 'Custom';
    this.selectedBrandDetails = getBrandDetails('Custom');
    console.log('Custom IR configuration detected:', {
      protocol: this.config.irProtocol,
      code: this.config.irCode.toString(16),
      bits: this.config.irBits
    });
  }

  /**
   * Called when user selects a different IR output pin
   */
  onPinChange(): void {
    console.log('Pin changed to:', this.selectedPin);

    if (!this.config) {
      return;
    }

    // Update the config with the selected pin
    this.config.irOutputPin = this.selectedPin;

    // If pin is disabled, also disable the protocol
    if (this.selectedPin === 255) {
      this.config.irProtocol = IRProtocol.NONE as number;
      this.selectedBrand = 'None';
      this.selectedBrandDetails = getBrandDetails('None');
      this.manualProtocol = 0;
    }

    // Update the shared config
    this.connectionService.setConfig(this.config);

    console.log('Updated IR output pin:', this.config.irOutputPin);

    this.cdr.detectChanges();
  }


  /**
   * Called when user selects a different IR button pin
   */
  onButtonChange(): void {
    console.log('Button changed to:', this.selectedButton);

    if (!this.config) {
      return;
    }

    // Update the config with the selected pin
    this.config.irButton = this.selectedButton;

    // Update the shared config
    this.connectionService.setConfig(this.config);

    console.log('Updated IR button pin:', this.config.irButton);

    this.cdr.detectChanges();
  }
  /**
   * Called when user selects a different TV brand
   */
  onBrandChange(): void {
    console.log('Brand changed to:', this.selectedBrand);

    // Get brand details for display
    this.selectedBrandDetails = getBrandDetails(this.selectedBrand);

    if (!this.config || !this.selectedBrandDetails) {
      return;
    }

    // Update the config with the selected brand's IR settings
    this.config.irProtocol = this.selectedBrandDetails.protocol;
    this.config.irCode = this.selectedBrandDetails.code;
    this.config.irBits = this.selectedBrandDetails.bits;

    // Update manual fields to reflect the selected brand
    this.manualProtocol = this.selectedBrandDetails.protocol;
    this.manualCodeHex = this.selectedBrandDetails.code.toString(16).toUpperCase().padStart(8, '0');
    this.manualBits = this.selectedBrandDetails.bits;

    // Update the shared config
    this.connectionService.setConfig(this.config);

    console.log('Updated IR config:', {
      protocol: this.config.irProtocol,
      code: '0x' + this.config.irCode.toString(16).toUpperCase(),
      bits: this.config.irBits
    });

    this.cdr.detectChanges();
  }

  /**
   * Called when user changes protocol or bits dropdown in manual config
   */
  onManualFieldChange(): void {
    if (!this.config) {
      return;
    }

    // Update config with manual values
    this.config.irProtocol = this.manualProtocol;
    this.config.irBits = this.manualBits;

    // Set dropdown to Custom since user is manually editing
    this.selectedBrand = 'Custom';
    this.selectedBrandDetails = getBrandDetails('Custom');

    // Update the shared config
    this.connectionService.setConfig(this.config);

    console.log('Manual field changed:', {
      protocol: this.manualProtocol,
      bits: this.manualBits
    });

    this.cdr.detectChanges();
  }

  /**
   * Called when user types in the hex code input
   */
  onManualCodeInput(): void {
    if (!this.config) {
      return;
    }

    // Parse the hex string to a number
    const cleanHex = this.manualCodeHex.replace(/[^0-9A-Fa-f]/g, '');
    const codeValue = parseInt(cleanHex, 16) || 0;

    // Update config with the parsed value (ensure unsigned)
    this.config.irCode = codeValue >>> 0;

    // Set dropdown to Custom since user is manually editing
    this.selectedBrand = 'Custom';
    this.selectedBrandDetails = getBrandDetails('Custom');

    // Update the shared config
    this.connectionService.setConfig(this.config);

    console.log('Manual code input:', {
      hex: this.manualCodeHex,
      parsed: codeValue,
      unsigned: codeValue >>> 0
    });

    this.cdr.detectChanges();
  }

  /**
   * Sends test IR command to verify configuration
   */
  testIRCommand(): void {
    if (!this.config || this.selectedBrand === 'None' || this.selectedPin === 255) {
      console.warn('Cannot test: No brand selected, pin disabled, or no config available');
      return;
    }

    console.log('Testing IR command for:', this.selectedBrand);

    // Save the config first, then the device can send the IR command
    this.saveConfiguration();

    // Note: You may need to add a specific command to the Arduino to trigger IR send
    // For now, we'll just log that the config was updated
    console.log('IR configuration updated. Trigger IR send on device to test.');
  }

  /**
   * Saves the IR configuration to the device
   */
  saveConfiguration(): void {
    if (this.config) {
      // The IR settings are already updated in this.config by onBrandChange()
      this.connectionService.setConfig(this.config);

      console.log('IR configuration saved:', {
        pin: this.config.irOutputPin,
        button: this.config.irButton,
        brand: this.selectedBrand,
        protocol: this.config.irProtocol,
        code: '0x' + this.config.irCode.toString(16).toUpperCase(),
        bits: this.config.irBits
      });
    }
  }

  /**
   * Legacy method for compatibility
   */
  updateConfig(): void {
    this.saveConfiguration();
  }

  get irButtonConflicts(): string[] {
    if (!this.config) {
      return [];
    }
    return getConflictMessagesForGroup(this.config, 'ir');
  }

  /**
   * Get formatted code string for display
   */
  getFormattedCode(): string {
    if (!this.selectedBrandDetails || this.selectedBrandDetails.code === 0) {
      return 'N/A';
    }
    return '0x' + this.selectedBrandDetails.code.toString(16).toUpperCase();
  }

  // ===== PiBeam / IR receiver capture -> hex code converter =====
  // Mirrors the byte packing IRTransmit.cpp uses on the board (sendNEC /
  // necAddFrame / necAddFrameExtended / sendSamsung) so the hex code produced
  // here is guaranteed to transmit the exact frame the user captured.

  private parseHexInput(value: string): number | null {
    if (!value) return null;
    const clean = value.trim().replace(/^0x/i, '');
    if (!/^[0-9a-fA-F]+$/.test(clean)) return null;
    const parsed = parseInt(clean, 16);
    return Number.isNaN(parsed) ? null : parsed;
  }

  private toHexByte(n: number): string {
    return '0x' + (n & 0xff).toString(16).toUpperCase().padStart(2, '0');
  }

  private toHexWord(n: number): string {
    return (n >>> 0).toString(16).toUpperCase().padStart(8, '0');
  }

  get converterHasValidInput(): boolean {
    return this.parseHexInput(this.converterAddress) !== null && this.parseHexInput(this.converterData) !== null;
  }

  get necStandardResult(): { addr: string; invAddr: string; cmd: string; invCmd: string; hex: string } | null {
    const address = this.parseHexInput(this.converterAddress);
    const data = this.parseHexInput(this.converterData);
    if (address === null || data === null) return null;

    const addr8 = address & 0xff;
    const invAddr8 = ~addr8 & 0xff;
    const cmd = data & 0xff;
    const invCmd = ~cmd & 0xff;
    const word = ((invCmd << 24) | (cmd << 16) | (invAddr8 << 8) | addr8) >>> 0;

    return { addr: this.toHexByte(addr8), invAddr: this.toHexByte(invAddr8), cmd: this.toHexByte(cmd), invCmd: this.toHexByte(invCmd), hex: this.toHexWord(word) };
  }

  get necExtendedResult(): { addrLow: string; addrHigh: string; cmd: string; invCmd: string; hex: string } | null {
    const address = this.parseHexInput(this.converterAddress);
    const data = this.parseHexInput(this.converterData);
    if (address === null || data === null) return null;

    const addrLow = address & 0xff;
    const addrHigh = (address >> 8) & 0xff;
    const cmd = data & 0xff;
    const invCmd = ~cmd & 0xff;
    const word = ((invCmd << 24) | (cmd << 16) | (addrHigh << 8) | addrLow) >>> 0;

    return { addrLow: this.toHexByte(addrLow), addrHigh: this.toHexByte(addrHigh), cmd: this.toHexByte(cmd), invCmd: this.toHexByte(invCmd), hex: this.toHexWord(word) };
  }

  get samsungResult(): { addr: string; cmd: string; invCmd: string; hex: string } | null {
    const address = this.parseHexInput(this.converterAddress);
    const data = this.parseHexInput(this.converterData);
    if (address === null || data === null) return null;

    const addr = address & 0xff;
    const cmd = data & 0xff;
    const invCmd = ~cmd & 0xff;
    const word = ((addr << 24) | (addr << 16) | (invCmd << 8) | cmd) >>> 0;

    return { addr: this.toHexByte(addr), cmd: this.toHexByte(cmd), invCmd: this.toHexByte(invCmd), hex: this.toHexWord(word) };
  }

  /**
   * Pushes a converter result straight into the manual IR code fields (and
   * the live config), the same way picking a TV brand or editing the manual
   * fields does.
   */
  applyConverterCode(protocol: 'nec' | 'samsung', hex: string | undefined): void {
    if (!hex || !this.config) {
      return;
    }

    this.manualProtocol = protocol === 'nec' ? (IRProtocol.NEC as number) : (IRProtocol.SAMSUNG as number);
    this.manualCodeHex = hex;
    this.manualBits = 32;

    this.config.irProtocol = this.manualProtocol;
    this.config.irCode = parseInt(hex, 16) >>> 0;
    this.config.irBits = this.manualBits;

    this.selectedBrand = 'Custom';
    this.selectedBrandDetails = getBrandDetails('Custom');

    this.connectionService.setConfig(this.config);
    this.cdr.detectChanges();
  }
}
