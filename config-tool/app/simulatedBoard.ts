import * as fs from 'fs';
import * as path from 'path';
import { IBoard } from './boardInterface';
import { ADMIN } from './models';

/**
 * Simulated Board Implementation
 * Emulates the behavior of the PinOne Ultra board for testing without hardware,
 * and for taking documentation screenshots (see DOCS_SCREENSHOTS.md).
 * Transport-agnostic, matching IBoard: emits data via a registered callback
 * instead of a mock SerialPort/EventEmitter (firmware upload / bootloader
 * triggering is inherently real-hardware-only and lives outside IBoard now,
 * see triggerBootloaderReset() in serialPort.ts and its simulation-mode
 * short-circuit in api.ts).
 *
 * The messages mirror the current firmware:
 *   C,<831 config values>,E   config, layout as BoardConfiguration.stringToConfig
 *   V,x.y.z                   firmware version (the tool's own version, so no mismatch dialog)
 *   B,<32 buttons>,<lock>     button states plus the button lock flag
 *   O,<63 outputs>,<night>    output values plus the night mode flag
 *   P,<mV>                    plunger in millivolts (0-3300)
 *   A,x,y,rawX,rawY,side      accelerometer
 *   W,state,ip0-3,rssi,artnet,otherUniverse   Wi-Fi status
 *   L,result,maxLeds,outputs  answer to the start of an addressable LED test
 *   R,S                       config saved
 */
export class SimulatedBoard implements IBoard {
    private open: boolean = false;
    private identifier: string = 'SIMULATED';
    private dataCallback: ((data: Buffer) => void) | undefined;
    private currentAdminMode: ADMIN | null = null;
    private dataInterval: NodeJS.Timeout | null = null;
    private simulatedConfig: Uint8Array | null = null;

    // Simulation state
    private plungerPosition: number = 655; // mV, resting position of the default config
    private accelX: number = 0;
    private accelY: number = 0;
    private buttonStates: number[] = new Array(32).fill(0);
    private outputStates: number[] = new Array(63).fill(0);
    private version: number[] = SimulatedBoard.toolVersion();

    // Wi-Fi settings from the last config the tool saved (byte layout of toConfigBytes)
    private wifiEnabled: boolean = false;
    private wifiSsid: string = '';

    // The tool shows a "Version Mismatch" dialog unless the board reports the
    // tool's own version, so report the version from package.json.
    private static toolVersion(): number[] {
        for (const candidate of [path.join(__dirname, '..', 'package.json'), path.join(__dirname, 'package.json')]) {
            try {
                const version: string = JSON.parse(fs.readFileSync(candidate, 'utf-8')).version;
                const parts = version.split('.').map((part) => parseInt(part, 10));
                if (parts.length === 3 && parts.every((part) => Number.isFinite(part)) && parts[0] >= 3) {
                    return parts;
                }
            } catch {
                // try the next location
            }
        }
        return [3, 0, 0];
    }

    isOpen(): boolean {
        return this.open;
    }

    getIdentifier(): string {
        return this.identifier;
    }

    getLastError(): string {
        return '';
    }

    isUnresponsive(): boolean {
        return false;
    }

    async reset(): Promise<boolean> {
        this.close();
        await new Promise((resolve) => setTimeout(resolve, 500));
        return true;
    }

    onData(callback: (data: Buffer) => void): void {
        this.dataCallback = callback;
    }

    private emit(message: string): void {
        this.dataCallback?.(Buffer.from(message));
    }

    async connect(port: string): Promise<string> {
        console.log('[Simulated Board] Connecting to simulated board on port:', port);

        return new Promise((resolve) => {
            setTimeout(() => {
                this.open = true;
                this.identifier = port === 'Auto' ? 'SIMULATED' : port;

                // Simulate the initial connection response after a short delay
                setTimeout(() => {
                    this.emit('DEBUG,CSD Board Connected\n');
                }, 50);

                // Don't send version automatically - wait for GET_VERSION admin command
                // This matches real board behavior where version is only sent when requested

                resolve(this.identifier);
            }, 10);
        });
    }

    async enableAdminFunction(admin: ADMIN): Promise<boolean> {
        console.log('[Simulated Board] Enabling admin function:', ADMIN[admin]);

        // Stop any existing data stream
        if (this.dataInterval) {
            clearInterval(this.dataInterval);
            this.dataInterval = null;
        }

        this.currentAdminMode = admin;

        // Start sending appropriate data based on admin mode
        switch (admin) {
            case ADMIN.BUTTONS:
                this.startButtonStream();
                break;
            case ADMIN.OUTPUTS:
                this.startOutputStream();
                break;
            case ADMIN.PLUNGER:
                this.startPlungerStream();
                break;
            case ADMIN.ACCEL:
                this.startAccelStream();
                break;
            case ADMIN.SEND_CONFIG:
                // Board should send its config to the app
                this.sendConfigData();
                break;
            case ADMIN.GET_CONFIG:
                // Board is ready to receive config from the app
                // (actual config data comes via sendConfig method)
                break;
            case ADMIN.SAVE_CONFIG:
                // Save config to board flash (simulated - already in memory)
                setTimeout(() => this.emit('R,S\n'), 100);
                break;
            case ADMIN.GET_VERSION:
                this.sendVersion();
                break;
            case ADMIN.WIFI_STATUS:
                this.sendWifiStatus();
                break;
            case ADMIN.OFF:
                // Stop all data streams
                break;
            case ADMIN.CONNECT:
                // Connection message already sent in connect()
                break;
        }

        return true;
    }

    sendOutputValue(output: number, value: number): void {
        console.log('[Simulated Board] Setting output', output, 'to value', value);
        if (output >= 0 && output < this.outputStates.length) {
            this.outputStates[output] = value;
        }
    }

    async sendLedFrames(frames: number[][]): Promise<boolean> {
        // Answers the start of a test like the firmware: OK, 600 LEDs, all 10 outputs
        if (frames.some((frame) => frame[3] === 1)) {
            setTimeout(() => this.emit('L,1,600,1023\n'), 20);
        }
        return this.open;
    }

    async sendBleMap(mapBytes: Uint8Array): Promise<boolean> {
        console.log('[Simulated Board] Received BLE button map, size:', mapBytes.length);
        return true;
    }

    async sendConfig(config?: Uint8Array): Promise<boolean> {
        if (config) {
            console.log('[Simulated Board] Receiving configuration, size:', config.length);
            // Store the configuration
            this.simulatedConfig = config;
            this.readWifiSettings(config);
            console.log('[Simulated Board] Configuration saved successfully');

            // The real board replies R,S once the config is stored
            setTimeout(() => this.emit('R,S\n'), 100);

            return true;
        } else {
            // Send current config
            this.sendConfigData();
            return true;
        }
    }

    close(): void {
        console.log('[Simulated Board] Closing connection');
        if (this.dataInterval) {
            clearInterval(this.dataInterval);
            this.dataInterval = null;
        }
        this.open = false;
    }

    // Private helper methods for streaming data

    private startButtonStream(): void {
        this.dataInterval = setInterval(() => {
            // Press one of the first few buttons now and then so the page shows live input
            // (on top of any presses set with simulateButtonPress)
            const second = Math.floor(Date.now() / 1000);
            const states = [...this.buttonStates];
            if (second % 3 === 0) {
                states[(second / 3) % 4] = 1;
            }

            // 32 button states, then the button lock flag (0 = unlocked)
            const message = `B,${states.join(',')},0\n`;
            this.emit(message);
        }, 50); // 20Hz update rate
    }

    private startOutputStream(): void {
        this.dataInterval = setInterval(() => {
            // 63 output values, then the night mode flag (0 = off)
            const message = `O,${this.outputStates.join(',')},0\n`;
            this.emit(message);
        }, 100); // 10Hz update rate
    }

    private startPlungerStream(): void {
        this.dataInterval = setInterval(() => {
            // Plunger sitting near its resting position, with a little ADC noise (mV)
            const noise = Math.floor((Math.random() - 0.5) * 10);
            this.plungerPosition = Math.max(0, Math.min(3300, 655 + noise));

            const message = `P,${this.plungerPosition}\n`;
            this.emit(message);
        }, 20); // 50Hz update rate
    }

    private startAccelStream(): void {
        this.dataInterval = setInterval(() => {
            // Gentle circular motion, well inside the default dead zone/tilt/max (150/5000/6000)
            // A gentle cabinet wobble (~0.5 Hz, a little past the default dead zone of 150),
            // which also keeps the tool's velocity preview well below clipping
            const time = Date.now() / 1000;
            this.accelX = Math.round(Math.sin(time * Math.PI) * 260);
            this.accelY = Math.round(Math.cos(time * Math.PI * 0.8) * 200);

            // Sensor x/y (offset corrected, before rotation), then the position the board
            // reports after its fixed 90 degree rotation, then mounted on side (0).
            // The tool previews unsaved orientation settings from the first pair.
            const reportedX = -this.accelY;
            const reportedY = this.accelX;
            const message = `A,${this.accelX},${this.accelY},${reportedX},${reportedY},0\n`;
            this.emit(message);
        }, 50); // 20Hz update rate
    }

    private sendConfigData(): void {
        setTimeout(() => {
            // Always send the default config. The byte array the tool sends and the
            // string the board returns have different layouts, so the saved config
            // isn't echoed back (only its Wi-Fi settings are kept, for the status).
            const message = `C,${this.createDefaultConfig()}\n`;
            this.emit(message);
        }, 100);
    }

    private sendVersion(): void {
        setTimeout(() => {
            const message = `V,${this.version.join('.')}\n`;
            this.emit(message);
        }, 50);
    }

    // W,state,ip0,ip1,ip2,ip3,rssi(-dBm),artnet,otherUniverse
    // state: 0 disabled, 1 no SSID, 3 connected. artnet 1 = receiving the configured universe.
    private sendWifiStatus(): void {
        let message: string;
        if (!this.wifiEnabled) {
            message = 'W,0,0,0,0,0,0,0,0\n';
        } else if (this.wifiSsid === '') {
            message = 'W,1,0,0,0,0,0,0,0\n';
        } else {
            message = 'W,3,192,168,1,50,55,1,0\n';
        }
        setTimeout(() => this.emit(message), 50);
    }

    // Byte layout from BoardConfiguration.toConfigBytes: 612 = Wi-Fi enabled, 613-644 = SSID
    private readWifiSettings(config: Uint8Array): void {
        if (config.length < 645) {
            return;
        }
        this.wifiEnabled = config[612] === 1;
        const ssidBytes = config.slice(613, 645);
        const end = ssidBytes.indexOf(0);
        this.wifiSsid = Buffer.from(end >= 0 ? ssidBytes.slice(0, end) : ssidBytes).toString('utf-8');
    }

    private static textBytes(value: string, length: number): number[] {
        const bytes = Array.from(Buffer.from(value, 'utf-8')).slice(0, length);
        while (bytes.length < length) bytes.push(0);
        return bytes;
    }

    private createDefaultConfig(): string {
        // 831 values + 'E' marker, laid out as BoardConfiguration.stringToConfig reads
        // them and filled with the BoardConfiguration defaults. Hardware status
        // values report every board as detected so the docs show the full UI.
        const config: number[] = [];
        const push = (...values: number[]) => config.push(...values);

        // toySpecialOption (0-62): outputs 1-15 on/off only (type 1 + PWM-disabled bit),
        // 16-31 light show, 32-63 normal
        push(...new Array(15).fill(9), ...new Array(16).fill(2), ...new Array(32).fill(0));
        push(...new Array(63).fill(0));    // turnOffState (63-125)
        push(...new Array(63).fill(255));  // maxOutputState (126-188)
        push(...new Array(63).fill(0));    // maxOutputTime (189-251)

        push(2716, 197, 655);              // plungerMax/Min/Mid in mV (252-254)
        push(1, 3, 0, 0);                  // solenoidButtonMap (255-258)
        push(1, 2, 0, 0);                  // solenoidOutputMap (259-262)
        push(0);                           // orientation (263)
        push(1);                           // accelerometer (264)
        push(0);                           // accelerometerMultiplier (265)
        push(150);                         // accelerometerDeadZone (266)
        push(0);                           // reserved (267)
        push(5000);                        // accelerometerTilt (268)
        push(6000);                        // accelerometerMax (269)
        push(10);                          // plungerAverageRead (270)
        push(13);                          // nightModeButton (271)
        push(0);                           // reserved (272)
        push(0);                           // reserved (273)
        push(3);                           // shiftButton (274)
        push(...new Array(32).fill(0));    // buttonKeys (275-306)
        push(0);                           // disableAccelOnPlungerMove (307)
        push(150);                         // enablePlungerQuickRelease (308)
        push(0);                           // disablePlungerWhenNotInUse (309)
        push(1);                           // keyboard mode, 1 = keyboard only (310)
        push(5000);                        // accelerometerTiltY (311)
        push(6000);                        // accelerometerMaxY (312)
        push(...new Array(24).fill(0));    // buttonKeyDebounce (313-336)
        push(0);                           // buttonDebounceCounter (337)
        push(1);                           // enablePlunger (338)
        push(200);                         // tiltSuppression (339)
        push(1);                           // enableLightShowAttract (340)
        push(10);                          // lightShowTime (341)
        push(1);                           // reverseButtonOutputPolarity (342)
        push(1);                           // disableUSBSuspend (343)
        push(0);                           // bluetoothEnabled (344)
        push(0);                           // debug (345)
        push(...Array.from({ length: 32 }, (_, i) => i + 1)); // buttonRemap (346-377)
        push(0, 0, 0, 0);                  // reserved (378-381)
        push(255);                         // irOutputPin (382, 255 = disabled)
        push(0);                           // irProtocol (383)
        push(0, 0, 0, 0);                  // irCode (384-387)
        push(0);                           // irBits (388)
        push(0);                           // irButton (389)
        push(0);                           // lowLatencyMode (390)
        push(50);                          // plungerRestingDeadZone (391)
        push(0);                           // accelerometerVelocityEnabled (392)
        push(100);                         // accelerometerVelocityDecayTime (393)
        push(160);                         // accelerometerVelocityScale (394)
        push(1);                           // legacySerialDofEnabled (395)
        push(...new Array(96).fill(0));    // keyboard profiles 2-4 (396-491)
        push(0);                           // profileCount (492)
        push(8);                           // profileSwitchButton (493)
        push(5000);                        // profileSwitchHoldTime (494)
        push(...new Array(16).fill(0));    // profileNotifyOutputs (495-510)
        push(3, 3, 3, 3);                  // profileNotifyPulseCount (511-514)
        push(0);                           // orientationRotation (515)
        push(0);                           // axisRotationOffset (516)
        push(255);                         // buttonLockButton (517, disabled)
        push(0x00, 0xC0, 0x01, 0x0F);      // lock allowed mask, buttons 1-4, 9, 23, 24 (518-521)

        // Bluetooth button map (522-553): slot per button, from the default Xbox mappings
        const bleMap = new Array(32).fill(0);
        const defaultMappings: [number, number][] = [
            [6, 1], [8, 2], [7, 3], [5, 4],   // A, B, X, Y
            [3, 5], [1, 6],                   // L-Shoulder, R-Shoulder
            [29, 7], [9, 8],                  // Back, Start
            [27, 9], [28, 10], [25, 11], [26, 12], // D-pad up, down, left, right
            [4, 13], [2, 14],                 // L-Trigger, R-Trigger
        ];
        for (const [button, slot] of defaultMappings) bleMap[button - 1] = slot;
        push(...bleMap);
        push(...SimulatedBoard.textBytes('PinOne', 32)); // deviceName (554-585)

        push(0x40, 0x41, 0x42);            // expansion boards detected (586-588)
        push(0x6B);                        // accelerometer detected (589)
        push(0);                           // softLimitEnabled (590)
        push(60);                          // softLimitKnee (591)
        push(0);                           // bleXboxMode (592)
        push(0, 1, 2, 3, 4);               // USB axes: nudge X/Y, plunger, velocity X/Y (593-597)
        push(0, 1, 3);                     // Bluetooth axes: nudge X/Y, plunger (598-600)
        push(1, 2, 0, 1);                  // rumble left/right output, PWM, threshold (601-604)
        push(Number(this.wifiEnabled));    // wifiEnabled (605)
        push(...SimulatedBoard.textBytes(this.wifiSsid, 32)); // wifiSsid (606-637)
        push(0);                           // wifiPasswordSet (638)
        push(0);                           // artnetUniverse (639)
        push(1);                           // artnetFirstChannel (640)
        push(0);                           // usbXInputMode (641)
        push(0);                           // plungerVelocityEnabled (642)
        push(...Array.from({ length: 32 }, (_, i) => (i >= 4 && i < 12 ? i + 21 : 0))); // shiftRemap (643-674)
        push(...new Array(128).fill(0));   // shifted keyboard keys, 4 profiles (675-802)
        for (let p = 0; p < 4; p++) {
            push(23, 255, 255, 255, 255, 255, 255); // plunger / tilt events, 4 profiles (803-830)
        }

        return config.join(',') + ',E';
    }

    // Public methods to control simulation for testing

    /**
     * Set the simulated plunger position in mV (for testing)
     */
    public setSimulatedPlungerPosition(position: number): void {
        this.plungerPosition = Math.max(0, Math.min(3300, position));
    }

    /**
     * Set the simulated accelerometer values (for testing)
     */
    public setSimulatedAccel(x: number, y: number): void {
        this.accelX = x;
        this.accelY = y;
    }

    /**
     * Simulate a button press (for testing)
     */
    public simulateButtonPress(buttonIndex: number, pressed: boolean): void {
        if (buttonIndex >= 0 && buttonIndex < this.buttonStates.length) {
            this.buttonStates[buttonIndex] = pressed ? 1 : 0;
        }
    }

    /**
     * Set the simulated firmware version (for testing)
     */
    public setSimulatedVersion(major: number, minor: number, patch: number): void {
        this.version = [major, minor, patch];
    }
}
