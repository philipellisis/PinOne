#!/usr/bin/env node
/**
 * Converts a PiBeam (or any NEC/Samsung IR decoder) Address/Data capture into
 * the 32-bit hex "IR Code" value expected by the IR Config screen
 * (src/app/ir-config/ir-config.component.html), matching exactly how
 * PinOne-Ultra/IRTransmit.cpp packs/unpacks the 32-bit irCode field.
 *
 * Usage:
 *   node scripts/pibeam-to-hex.js --address 0004 --data 08
 *   node scripts/pibeam-to-hex.js --protocol samsung --address E0 --data 66
 *   node scripts/pibeam-to-hex.js --decode F708FB04
 *
 * Flags:
 *   --protocol nec|samsung   Protocol the code was captured as (default: nec)
 *   --address <hex>          Address value reported by the decoder
 *   --data <hex>             Data/Command value reported by the decoder
 *   --decode <hex>           Instead of encoding, decode an existing 32-bit
 *                            IR Code hex string back into address/command
 *                            (useful for double-checking a value already in
 *                            the config tool).
 */

function parseHexArg(name, value) {
  if (value === undefined) return undefined;
  const clean = value.replace(/^0x/i, '');
  const parsed = parseInt(clean, 16);
  if (Number.isNaN(parsed)) {
    throw new Error(`Could not parse ${name} "${value}" as hex`);
  }
  return parsed;
}

function toHexByte(n) {
  return '0x' + (n & 0xff).toString(16).toUpperCase().padStart(2, '0');
}

function toHexWord(n) {
  return (n >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

function encodeNEC(address, command) {
  const cmd = command & 0xff;
  const invCmd = ~cmd & 0xff;

  // Standard NEC: 8-bit address, second byte is its bitwise complement.
  // This is what the vast majority of TV remotes (and PiBeam's simplified
  // "Address: 0xNN" printout) actually mean.
  const addr8 = address & 0xff;
  const invAddr8 = ~addr8 & 0xff;
  const standardWord = ((invCmd << 24) | (cmd << 16) | (invAddr8 << 8) | addr8) >>> 0;

  // Extended NEC: genuine 16-bit address, transmitted as low byte then high
  // byte (no complement relationship between them). Needed for remotes that
  // truly use a 16-bit address rather than the classic 8/8 scheme.
  const addrLow = address & 0xff;
  const addrHigh = (address >> 8) & 0xff;
  const extendedWord = ((invCmd << 24) | (cmd << 16) | (addrHigh << 8) | addrLow) >>> 0;

  return { standardWord, extendedWord, addr8, invAddr8, addrLow, addrHigh, cmd, invCmd };
}

function encodeSamsung(address, command) {
  // Samsung repeats the address byte instead of complementing it:
  // byte0=cmd, byte1=~cmd, byte2=address, byte3=address
  const addr = address & 0xff;
  const cmd = command & 0xff;
  const invCmd = ~cmd & 0xff;
  const word = ((addr << 24) | (addr << 16) | (invCmd << 8) | cmd) >>> 0;
  return { word, addr, cmd, invCmd };
}

// Mirrors IRTransmit::sendNEC()'s decision logic, so decoding a hex code
// here tells you exactly which frame type PinOne-Ultra will actually transmit.
function decodeNEC(word) {
  const b0 = word & 0xff;
  const b1 = (word >> 8) & 0xff;
  const b2 = (word >> 16) & 0xff;
  const b3 = (word >> 24) & 0xff;

  const cmdValid = ((~b2) & 0xff) === b3;
  const addrStandard = ((~b0) & 0xff) === b1;

  if (cmdValid && addrStandard) {
    return { frame: 'standard 8-bit address', address: b0, command: b2 };
  } else if (cmdValid) {
    return { frame: 'extended 16-bit address', address: (b1 << 8) | b0, command: b2 };
  }
  return { frame: 'standard 8-bit address (unverified complement)', address: b0, command: b2 };
}

function printEncodeResult(protocol, address, data) {
  console.log(`PiBeam capture: Address=0x${address.toString(16).toUpperCase()} Data=0x${data.toString(16).toUpperCase()}\n`);

  if (protocol === 'samsung') {
    const r = encodeSamsung(address, data);
    console.log('Protocol: Samsung');
    console.log(`Bytes: address=${toHexByte(r.addr)} address=${toHexByte(r.addr)} cmd=${toHexByte(r.cmd)} invCmd=${toHexByte(r.invCmd)}\n`);
    console.log('Enter in the IR Config screen:');
    console.log(`  Protocol: Samsung`);
    console.log(`  IR Code (Hex): ${toHexWord(r.word)}`);
    console.log(`  Bits: 32`);
    return;
  }

  const r = encodeNEC(address, data);
  console.log('Protocol: NEC\n');

  console.log('Most likely match (standard 8-bit address - this is what PiBeam');
  console.log('usually means when it prints a simplified "Address: 0xNN"):');
  console.log(`  Bytes: addr=${toHexByte(r.addr8)} invAddr=${toHexByte(r.invAddr8)} cmd=${toHexByte(r.cmd)} invCmd=${toHexByte(r.invCmd)}`);
  console.log('  Enter in the IR Config screen:');
  console.log('    Protocol: NEC');
  console.log(`    IR Code (Hex): ${toHexWord(r.standardWord)}`);
  console.log('    Bits: 32\n');

  console.log('If your TV does not respond, try the 16-bit "extended address"');
  console.log('form instead (used by remotes with a real 16-bit address, not the');
  console.log('classic 8/8 complement scheme):');
  console.log(`  Bytes: addrLow=${toHexByte(r.addrLow)} addrHigh=${toHexByte(r.addrHigh)} cmd=${toHexByte(r.cmd)} invCmd=${toHexByte(r.invCmd)}`);
  console.log('  Enter in the IR Config screen:');
  console.log('    Protocol: NEC');
  console.log(`    IR Code (Hex): ${toHexWord(r.extendedWord)}`);
  console.log('    Bits: 32');
}

function printDecodeResult(hex) {
  const word = parseHexArg('--decode', hex) >>> 0;
  const r = decodeNEC(word);
  console.log(`IR Code 0x${toHexWord(word)} as NEC:`);
  console.log(`  Frame type: ${r.frame}`);
  console.log(`  Address: 0x${r.address.toString(16).toUpperCase()}`);
  console.log(`  Command: 0x${r.command.toString(16).toUpperCase()}`);
}

function main() {
  const args = process.argv.slice(2);
  const opts = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--decode') {
      opts.decode = args[++i];
    } else if (arg === '--protocol') {
      opts.protocol = args[++i];
    } else if (arg === '--address') {
      opts.address = args[++i];
    } else if (arg === '--data' || arg === '--command') {
      opts.data = args[++i];
    } else if (arg === '--help' || arg === '-h') {
      opts.help = true;
    }
  }

  if (opts.help || (!opts.decode && (opts.address === undefined || opts.data === undefined))) {
    console.log(__doc());
    process.exitCode = opts.help ? 0 : 1;
    return;
  }

  if (opts.decode) {
    printDecodeResult(opts.decode);
    return;
  }

  const protocol = (opts.protocol || 'nec').toLowerCase();
  const address = parseHexArg('--address', opts.address);
  const data = parseHexArg('--data', opts.data);
  printEncodeResult(protocol, address, data);
}

function __doc() {
  return `Usage:
  node scripts/pibeam-to-hex.js --address 0004 --data 08
  node scripts/pibeam-to-hex.js --protocol samsung --address E0 --data 66
  node scripts/pibeam-to-hex.js --decode F708FB04

Flags:
  --protocol nec|samsung   Protocol the code was captured as (default: nec)
  --address <hex>          Address value reported by the decoder
  --data <hex>             Data/Command value reported by the decoder
  --decode <hex>           Decode an existing 32-bit IR Code hex value back
                           into address/command instead of encoding`;
}

main();
