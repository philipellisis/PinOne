import { ADMIN } from './models';

/**
 * Interface defining the contract for board communication.
 * This allows for both real hardware and simulated implementations.
 * Transport-agnostic on purpose: the real implementation talks over USB HID,
 * the simulated one fakes it in memory. Firmware upload / bootloader
 * triggering is inherently serial-specific and lives outside this interface
 * (see triggerBootloaderReset() in serialPort.ts).
 */
export interface IBoard {
    /**
     * Whether the board connection is currently open
     */
    isOpen(): boolean;

    /**
     * A human-readable identifier for the current connection (COM path for
     * simulation, HID device path for real hardware)
     */
    getIdentifier(): string;

    /**
     * Register a callback invoked with each raw data chunk received from the
     * board (already reassembled into the same newline-delimited string
     * protocol the rest of the app expects)
     */
    onData(callback: (data: Buffer) => void): void;

    /**
     * Connect to the board
     * @param port - The port to connect to (or "Auto" for auto-detection)
     * @returns Promise resolving to the connected port path, or empty string if failed
     */
    connect(port: string): Promise<string>;

    /**
     * Human-readable detail on why the last connect() call failed, or ''
     * if the last attempt succeeded (or none has been made yet).
     */
    getLastError(): string;

    /**
     * Whether the last connect() call found the board but got no answer from it,
     * the case where resetting the board can help.
     */
    isUnresponsive(): boolean;

    /**
     * Close the connection, restart the board and wait for it to come back.
     * @returns Promise resolving to false if the board didn't restart
     */
    reset(): Promise<boolean>;

    /**
     * Enable an admin function (changes what data the board sends)
     * @param admin - The admin mode to enable
     * @returns Promise resolving when complete
     */
    enableAdminFunction(admin: ADMIN): Promise<boolean>;

    /**
     * Send an output value to the board
     * @param output - The output number
     * @param value - The value to set
     */
    sendOutputValue(output: number, value: number): void;

    /**
     * Send configuration data to the board
     * @param config - The configuration data as a Uint8Array
     * @returns Promise resolving to success status
     */
    sendConfig(config: Uint8Array): Promise<boolean>;

    /**
     * Send BLE button map to the board (forwarded to ESP32 via SPI)
     * @param mapBytes - 32-byte slot map indexed by PinOne button index
     * @returns Promise resolving to success status
     */
    sendBleMap(mapBytes: Uint8Array): Promise<boolean>;

    /**
     * Send addressable LED test frames, in order (see firmware LedStrips.h)
     * @param frames - whole HID reports of 63 bytes, starting with [0, 250, 17]
     * @returns Promise resolving to false if they weren't sent
     */
    sendLedFrames(frames: number[][]): Promise<boolean>;

    /**
     * Close the connection to the board
     */
    close(): void;
}
