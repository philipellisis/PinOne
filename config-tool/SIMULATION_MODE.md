# PinOne Board Simulation Mode

This document explains how to use the simulation mode to develop and test the CSD Config Tool without needing physical PinOne hardware.

## Overview

The simulation system provides a complete emulation of the PinOne board, including:
- Serial port communication
- All admin modes (buttons, outputs, plunger, accelerometer, configuration)
- Realistic sensor data generation
- Configuration management

## Architecture

The simulation system uses a factory pattern with the following components:

1. **IBoard Interface** (`app/boardInterface.ts`) - Defines the contract for board communication
2. **Board Class** (`app/serialPort.ts`) - Real hardware implementation
3. **SimulatedBoard Class** (`app/simulatedBoard.ts`) - Simulated hardware implementation
4. **BoardFactory** (`app/boardFactory.ts`) - Creates the appropriate board instance

## Enabling Simulation Mode

### 1. In the Tool

Turn on **Simulation Mode** in the header before connecting, then click **Connect**. It is off
again the next time the tool starts. While it is on:

- The header shows "Simulated Board" once connected.
- The firmware update and troubleshooting options are hidden, and Steam's config file and
  boards paired over Bluetooth are left alone.
- Names, controller mappings and the LED setup are kept in their own `simulated-*` files in
  the PinOne settings folder, so they don't replace those of a real board.

The other ways are for development:

### 2. Environment Variable

Set the `PINONE_SIMULATE` environment variable before starting the application:

**Windows (PowerShell):**
```powershell
$env:PINONE_SIMULATE="true"
npm start
```

**Windows (CMD):**
```cmd
set PINONE_SIMULATE=true
npm start
```

**Linux/Mac:**
```bash
PINONE_SIMULATE=true npm start
```

### 3. Programmatically in Code

You can enable simulation mode programmatically by calling:

```typescript
import { BoardFactory } from './app/boardFactory';

BoardFactory.setSimulationMode(true);
```

### 4. Runtime via IPC (From Renderer Process)

The Angular application can toggle simulation mode at runtime:

```typescript
// Enable simulation mode
await window.electronAPI.setSimulationMode(true);

// Check current mode
const { simulationMode } = await window.electronAPI.getSimulationMode();
console.log('Simulation mode:', simulationMode);
```

## Simulated Behavior

### Connection
When connecting to the simulated board:
- Returns port path as `'SIMULATED'`
- Sends connection message: `DEBUG,CSD Board Connected`
- Reports the version from `package.json` when asked, so there is no version mismatch dialog

### Admin Modes

The simulated board answers the admin commands with the same messages as the current firmware:

| Admin mode | Message | Notes |
|---|---|---|
| PLUNGER | `P,<mV>` | 50Hz, resting near 655 mV with a little noise |
| ACCEL | `A,<x>,<y>,<reportedX>,<reportedY>,<mountedOnSide>` | 20Hz, a gentle ~0.5 Hz wobble just past the default dead zone |
| BUTTONS | `B,<32 buttons>,<lock>` | 20Hz, presses one of buttons 1-4 every few seconds |
| OUTPUTS | `O,<63 outputs>,<night mode>` | 10Hz, reflects values set with `setOutputValue` |
| SEND_CONFIG | `C,<831 values>,E` | The default configuration, see below |
| GET_VERSION | `V,x.y.z` | The version in `package.json` |
| WIFI_STATUS | `W,state,ip0,ip1,ip2,ip3,rssi,artnet,otherUniverse` | Disabled until a config with Wi-Fi on is saved, then connected at 192.168.1.50 and receiving ArtNet |
| LED_TEST | `L,<result>,<max LEDs>,<strip mask>` | Every strip usable. Sent when a test starts; the LED colors are ignored |
| SAVE_CONFIG / config sent | `R,S` | Config saved |

### Configuration

The simulator always sends the default configuration (the `BoardConfiguration` defaults),
with every expansion board and the accelerometer reported as detected. It accepts a
configuration from the tool and replies `R,S`, but only keeps its Wi-Fi settings (used for
the Wi-Fi status), because the byte layout the tool sends differs from the string layout
the board returns.

When fields are added to the board config, add them to `createDefaultConfig()` in
`app/simulatedBoard.ts` in the order `BoardConfiguration.stringToConfig` reads them.

The simulator is also used to take the docs screenshots, see `DOCS_SCREENSHOTS.md`.

## Testing Features

The SimulatedBoard class includes public methods for controlling simulation during tests:

```typescript
const board = new SimulatedBoard();

// Control plunger position
board.setSimulatedPlungerPosition(600);

// Control accelerometer values
board.setSimulatedAccel(0.5, -0.3);

// Simulate button press
board.simulateButtonPress(3, true); // Press button 3
board.simulateButtonPress(3, false); // Release button 3

// Change firmware version
board.setSimulatedVersion(3, 0, 0);
```

## Development Workflow

### 1. Start Development with Simulation

```bash
# Set environment variable
export PINONE_SIMULATE=true  # Linux/Mac
# or
set PINONE_SIMULATE=true  # Windows CMD
# or
$env:PINONE_SIMULATE="true"  # Windows PowerShell

# Start the application
npm start
```

### 2. Connect to Simulated Board

In the application:
- Turn on "Simulation Mode" (already on with the environment variable)
- Click "Connect"
- The simulated board will connect immediately
- The header shows "Simulated Board"

### 3. Test Features

All features work with the simulated board:
- View live plunger data
- Monitor accelerometer readings
- Test button configurations
- Send and receive configurations
- Test output controls

### 4. Switch to Real Hardware

Disconnect, then turn "Simulation Mode" off.

## Debugging

The simulation system includes console logging:

```
[BoardFactory] Creating simulated board
[Simulated Board] Connecting to simulated board on port: Auto
[Simulated Board] Enabling admin function: PLUNGER
[Simulated Board] Closing connection
```

Watch the console for these messages to verify simulation mode is active.

## Implementation Details

### Mock SerialPort

The `MockSerialPort` class emulates the SerialPort API:
- `isOpen` property
- `path` property
- `open()`, `close()`, `write()` methods
- `data` and `error` events
- EventEmitter-based event system

### Data Generation

Data is generated using timers and mathematical functions:
- Plunger: resting position with noise
- Accelerometer: slow sine wobble on both axes
- Buttons: one of buttons 1-4 pressed every few seconds
- Outputs: Reflects set values

### Timing

Update rates match real hardware:
- Plunger: 50Hz (every 20ms)
- Accelerometer: 20Hz (every 50ms)
- Buttons: 20Hz (every 50ms)
- Outputs: 10Hz (every 100ms)

## Troubleshooting

### Simulation not activating
- Check environment variable is set: `echo $PINONE_SIMULATE`
- Check console for `[BoardFactory] Creating simulated board` message
- Verify you restarted the application after setting the variable

### No data being received
- Verify admin mode is enabled
- Check that connection was successful
- Look for simulation log messages in console

### Configuration errors
- The tool expects 831 config values followed by `E`
- Check console for error messages
- Verify configuration ends with marker byte (42 or 'E')

## Future Enhancements

Possible additions to the simulation system:
- Configurable simulation parameters (noise levels, ranges, etc.)
- Record/playback mode for specific test scenarios
- Multiple device profiles (different firmware versions)
- Fault injection for error testing
- Configuration presets for different board setups

## API Reference

### BoardFactory

```typescript
// Create a board (real or simulated based on configuration)
const board = BoardFactory.createBoard();

// Explicitly set simulation mode
BoardFactory.setSimulationMode(true);

// Get current mode
const isSimulated = BoardFactory.getSimulationMode();

// Reset to use environment variable
BoardFactory.resetSimulationMode();
```

### IPC Methods (Electron)

```typescript
// Set simulation mode
await window.electronAPI.setSimulationMode(enabled: boolean);

// Get simulation mode status
await window.electronAPI.getSimulationMode();
```

## License

This simulation system is part of the CSD Config Tool and follows the same license.
