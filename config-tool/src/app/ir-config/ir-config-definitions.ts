/**
 * IR Configuration Definitions for TV Power Commands
 *
 * This file contains IR signal definitions for various TV brands.
 * The Arduino implementation uses protocol-based sending with codes stored as:
 * - irProtocol: Protocol type (0=None, 1=NEC, 2=Samsung, 3=Sony)
 * - irCode: 32-bit code value
 * - irBits: Number of bits (used for Sony protocol, typically 12, 15, or 20)
 */

// Protocol constants matching IRTransmit.h
export enum IRProtocol {
  NONE = 0,
  NEC = 1,
  SAMSUNG = 2,
  SONY = 3
}

export interface TvBrandConfig {
  name: string;
  protocol: IRProtocol;
  protocolName: string;
  description: string;
  code: number;      // 32-bit IR code
  bits: number;      // Number of bits (relevant for Sony protocol)
}

/**
 * TV Brand Definitions
 * These codes are based on common IR remote databases and may need adjustment
 * for specific TV models.
 */
export const TV_BRANDS: TvBrandConfig[] = [
  {
    name: 'None',
    protocol: IRProtocol.NONE,
    protocolName: 'None',
    description: 'No IR signal configured',
    code: 0,
    bits: 0
  },
  {
    name: 'Custom',
    protocol: IRProtocol.NEC,
    protocolName: 'Custom',
    description: 'Custom IR code - enter your own values',
    code: 0,
    bits: 32
  },
  {
    name: 'LG',
    protocol: IRProtocol.NEC,
    protocolName: 'NEC',
    description: 'LG TV Power On/Off',
    code: 0x20DF10EF,  // LG Power toggle
    bits: 32
  },
  {
    name: 'Samsung',
    protocol: IRProtocol.SAMSUNG,
    protocolName: 'Samsung',
    description: 'Samsung TV Power On',
    code: 0xE0E09966,  // Samsung Power On
    bits: 32
  },
  {
    name: 'Sony',
    protocol: IRProtocol.SONY,
    protocolName: 'Sony SIRC',
    description: 'Sony TV Power On',
    code: 0x750,       // Sony Power (12-bit SIRC)
    bits: 12
  },
  {
    name: 'Panasonic',
    protocol: IRProtocol.NEC,
    protocolName: 'NEC',
    description: 'Panasonic TV Power On/Off',
    code: 0x40040100BCBD,  // Panasonic uses 48-bit, but we'll use a common NEC variant
    bits: 32
  },
  {
    name: 'Toshiba',
    protocol: IRProtocol.NEC,
    protocolName: 'NEC',
    description: 'Toshiba TV Power On/Off',
    code: 0x02FD48B7,  // Toshiba Power NEC code
    bits: 32
  },
  {
    name: 'Vizio',
    protocol: IRProtocol.NEC,
    protocolName: 'NEC',
    description: 'Vizio TV Power On/Off',
    code: 0x20DF23DC,  // Vizio uses NEC-like protocol
    bits: 32
  },
  {
    name: 'Sharp',
    protocol: IRProtocol.NEC,
    protocolName: 'NEC',
    description: 'Sharp TV Power On/Off',
    code: 0x8512AA55,  // Sharp Power NEC code
    bits: 32
  },
  {
    name: 'Philips',
    protocol: IRProtocol.NEC,
    protocolName: 'NEC',
    description: 'Philips TV Power On/Off',
    code: 0x0C0000FF,  // Philips Power NEC code
    bits: 32
  },
  {
    name: 'Hisense',
    protocol: IRProtocol.NEC,
    protocolName: 'NEC',
    description: 'Hisense TV Power On/Off',
    code: 0x10080708,  // Hisense Power NEC code
    bits: 32
  },
  {
    name: 'TCL',
    protocol: IRProtocol.NEC,
    protocolName: 'NEC',
    description: 'TCL TV Power On/Off',
    code: 0x40BF12ED,  // TCL Power NEC code
    bits: 32
  },
    {
    name: 'TCL2',
    protocol: IRProtocol.NEC,
    protocolName: 'NEC',
    description: 'TCL TV Power On/Off',
    code: 0x57E318E7,  // TCL Power NEC code
    bits: 32
  },
      {
    name: 'TCL3',
    protocol: IRProtocol.NEC,
    protocolName: 'NEC',
    description: 'TCL TV Power On/Off',
    code: 0x57E3F00F,  // TCL Power NEC code
    bits: 32
  },
  {
    name: 'Insignia',
    protocol: IRProtocol.NEC,
    protocolName: 'NEC',
    description: 'Insignia TV Power On/Off',
    code: 0xF00F0586,  // Insignia Power NEC code
    bits: 32
  },
  {
    name: 'Roku TV',
    protocol: IRProtocol.NEC,
    protocolName: 'NEC',
    description: 'Roku TV Power On/Off',
    code: 0x57A0E51A,  // Roku TV Power NEC code
    bits: 32
  }
];

/**
 * Get IR configuration for a specific TV brand
 */
export function getIRConfigForBrand(brandName: string): TvBrandConfig | undefined {
  return TV_BRANDS.find(b => b.name === brandName);
}

/**
 * Get list of available TV brand names for dropdown
 */
export function getTVBrandNames(): string[] {
  return TV_BRANDS.map(brand => brand.name);
}

/**
 * Get brand details by name (alias for getIRConfigForBrand)
 */
export function getBrandDetails(brandName: string): TvBrandConfig | undefined {
  return getIRConfigForBrand(brandName);
}

/**
 * Get protocol name as string
 */
export function getProtocolName(protocol: IRProtocol): string {
  switch (protocol) {
    case IRProtocol.NONE: return 'None';
    case IRProtocol.NEC: return 'NEC';
    case IRProtocol.SAMSUNG: return 'Samsung';
    case IRProtocol.SONY: return 'Sony SIRC';
    default: return 'Unknown';
  }
}
