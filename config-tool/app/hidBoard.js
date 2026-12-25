"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HidBoard = void 0;
exports.waitForConfigDevice = waitForConfigDevice;
const events_1 = require("events");
const HID = require("node-hid");
const models_1 = require("./models");
const pinOneUsbIds_1 = require("./pinOneUsbIds");
// Must match firmware UsbHid.cpp: USB.VID(0x39F5) / USB.PID(0x920A; 0x9208 up
// to 3.4.1; 0x9209 in XInput mode, which keeps the same config channel), and the
// USBHIDVendor channel's report ID (HID_REPORT_ID_VENDOR = 6, from the
// ESP32 core's USBHID.h report-id enum), constructed with prepend_size=true
// so every device->host report's 2nd byte is the count of valid payload
// bytes that follow. The 0xFF00 (Vendor-Defined) usage page only exists on
// this wired collection — the BLE HID profile has no such collection — so
// filtering on it can't accidentally pick up a BLE-paired instance of the
// same VID/PID.
const VENDOR_ID = pinOneUsbIds_1.PINONE_VENDOR_ID;
const PRODUCT_IDS = pinOneUsbIds_1.PINONE_USB_PRODUCT_IDS;
const CONFIG_USAGE_PAGE = 0xFF00;
const CONFIG_REPORT_ID = 6;
const REPORT_SIZE = 64; // report ID byte + 63 payload bytes
const PAYLOAD_SIZE = 63;
const CONNECTED_MESSAGE = 'DEBUG,CSD Board Connected';
// The connect request is repeated until the board answers: a single one can be lost,
// and a board that was just plugged in takes several seconds before it answers at all.
const CONNECT_ATTEMPTS = 8;
const CONNECT_REPLY_TIMEOUT_MS = 1250;
// Board reset. Must match RESET_REQUEST in firmware UsbHid.cpp. Firmware from before
// that takes the first three bytes as a plain admin RESET and ignores the rest.
const RESET_REQUEST = [0, 250, models_1.ADMIN.RESET, ...Buffer.from('RESET!', 'latin1')];
const RESET_LEAVE_TIMEOUT_MS = 4000;
const RESET_RETURN_TIMEOUT_MS = 20000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function findConfigDevicePath() {
    const match = HID.devices().find((d) => d.vendorId === VENDOR_ID && PRODUCT_IDS.includes(d.productId) && d.usagePage === CONFIG_USAGE_PAGE);
    return match === null || match === void 0 ? void 0 : match.path;
}
// Resolves true once the board is on the USB bus, false if it isn't within timeoutMs.
function waitForConfigDevice() {
    return __awaiter(this, arguments, void 0, function* (timeoutMs = RESET_RETURN_TIMEOUT_MS) {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
            if (findConfigDevicePath()) {
                yield sleep(1000); // let Windows finish setting the device up
                return true;
            }
            yield sleep(250);
        }
        return false;
    });
}
// Builds a full 64-byte OUTPUT report: [reportId, ...payload, zero-padded].
function buildOutputReport(payload) {
    const report = new Array(REPORT_SIZE).fill(0);
    report[0] = CONFIG_REPORT_ID;
    for (let i = 0; i < payload.length && i < PAYLOAD_SIZE; i++) {
        report[1 + i] = payload[i] & 0xFF;
    }
    return report;
}
class HidBoard {
    constructor() {
        this.path = '';
        this.lastError = '';
        // The last connect() found the board but got no usable answer from it
        this.unresponsive = false;
        // Small internal line accumulator used only to detect the CONNECT
        // handshake response — separate from dataCallback so it doesn't
        // interfere with the app-level line reassembly in api.ts's onData,
        // which expects raw (not pre-split) chunks, same as the old serial path.
        this.handshakeBuffer = '';
        this.handshakeEmitter = new events_1.EventEmitter();
        // True while a config transfer is in progress. Incoming reports are not
        // forwarded to the app during that window, so a streaming page (accelerometer,
        // buttons, ...) can't flood the renderer while the config is being written.
        this.quiet = false;
        this.lastReportTime = 0;
        // True while the config bytes are being written. The board reads them as a raw
        // byte stream, so a command from a page (e.g. a status poll) sent in that window
        // would land inside the config and garble it.
        this.writingConfig = false;
        this.reconnecting = false;
    }
    isOpen() {
        return !!this.device;
    }
    getIdentifier() {
        return this.path;
    }
    getLastError() {
        return this.lastError;
    }
    isUnresponsive() {
        return this.unresponsive;
    }
    onData(callback) {
        this.dataCallback = callback;
    }
    handleReport(data) {
        var _a;
        // byte0 = report ID, byte1 = valid payload length (prepend_size),
        // remaining bytes = the exact original stream bytes for this chunk.
        if (data.length < 2)
            return;
        const validLength = data[1];
        const payload = data.subarray(2, 2 + validLength);
        if (payload.length === 0)
            return;
        this.lastReportTime = Date.now();
        if (!this.quiet) {
            (_a = this.dataCallback) === null || _a === void 0 ? void 0 : _a.call(this, payload);
        }
        this.handshakeBuffer += payload.toString('latin1');
        let newlineIndex;
        while ((newlineIndex = this.handshakeBuffer.indexOf('\n')) !== -1) {
            const line = this.handshakeBuffer.slice(0, newlineIndex).trim();
            this.handshakeBuffer = this.handshakeBuffer.slice(newlineIndex + 1);
            this.handshakeEmitter.emit('line', line);
        }
    }
    sendReport(payload) {
        if (!this.device)
            return;
        try {
            this.device.write(buildOutputReport(payload));
        }
        catch (err) {
            console.error('[HidBoard] Write failed, treating device as disconnected:', err);
            this.handleDeviceFailure();
        }
    }
    // Tears down the (now unusable) native handle and starts polling for
    // the device to reappear. Safe to call more than once — e.g. node-hid
    // can keep emitting 'error' on an already-abandoned device object.
    handleDeviceFailure() {
        if (!this.device)
            return;
        try {
            this.device.close();
        }
        catch (err) {
            console.error('[HidBoard] Error closing failed device:', err);
        }
        this.device = undefined;
        this.startReconnectLoop();
    }
    startReconnectLoop() {
        if (this.reconnectTimer)
            return;
        this.reconnectTimer = setInterval(() => {
            void this.attemptReconnect();
        }, HidBoard.RECONNECT_INTERVAL_MS);
    }
    stopReconnectLoop() {
        if (this.reconnectTimer) {
            clearInterval(this.reconnectTimer);
            this.reconnectTimer = undefined;
        }
    }
    attemptReconnect() {
        return __awaiter(this, void 0, void 0, function* () {
            if (this.device || this.reconnecting)
                return;
            if (!findConfigDevicePath())
                return; // not back on the bus yet
            this.reconnecting = true;
            try {
                // connect() unconditionally stops the reconnect loop on entry,
                // so on anything short of success we need to restart polling.
                const path = yield this.connect(this.path);
                if (path) {
                    console.log('[HidBoard] Reconnected to device at', path);
                }
                else {
                    this.startReconnectLoop();
                }
            }
            catch (err) {
                console.error('[HidBoard] Reconnect attempt failed:', err);
                this.startReconnectLoop();
            }
            finally {
                this.reconnecting = false;
            }
        });
    }
    connect(_port) {
        return __awaiter(this, void 0, void 0, function* () {
            // HID auto-discovers the device by VID/PID/usage page, so the port
            // parameter (kept only for IBoard-shape compatibility with the
            // firmware-upload COM-port flow) is unused here.
            this.stopReconnectLoop();
            this.unresponsive = false;
            if (this.device) {
                this.close();
            }
            const path = findConfigDevicePath();
            if (!path) {
                this.lastError = 'PinOne device not found on the USB bus';
                return '';
            }
            try {
                this.device = new HID.HID(path);
            }
            catch (err) {
                const message = err instanceof Error ? err.message : String(err);
                console.error('[HidBoard] Failed to open device:', err);
                // On macOS, opening a HID device the OS considers keyboard-capable
                // (this board can act as one in keyboard mode) is gated by the
                // Input Monitoring privacy permission. hidapi surfaces that as
                // IOKit error 0xE00002E2 ("not permitted") rather than a normal
                // access-denied message, so callers need the raw text to tell
                // this apart from "device unplugged" or "already open elsewhere".
                this.lastError = message;
                this.device = undefined;
                return '';
            }
            this.lastError = '';
            this.path = path;
            this.handshakeBuffer = '';
            const device = this.device;
            device.on('data', (data) => this.handleReport(data));
            device.on('error', (err) => {
                console.error('[HidBoard] Device error:', err);
                if (this.device === device)
                    this.handleDeviceFailure();
            });
            for (let attempt = 1; attempt <= CONNECT_ATTEMPTS; attempt++) {
                // The listener goes on before the request, so a fast reply isn't missed
                const reply = this.waitForConnectReply(CONNECT_REPLY_TIMEOUT_MS);
                void this.enableAdminFunction(models_1.ADMIN.CONNECT);
                if (this.device !== device)
                    break; // the write failed
                if ((yield reply) && this.device === device) {
                    console.log(`[HidBoard] Connected on attempt ${attempt}`);
                    return this.path;
                }
                if (this.device !== device)
                    break; // closed, or the device failed, meanwhile
                console.warn(`[HidBoard] No answer to connect attempt ${attempt}/${CONNECT_ATTEMPTS}`);
            }
            this.unresponsive = true;
            if (this.device === device) {
                this.lastError = 'Device opened but did not respond to the connect handshake';
            }
            else {
                this.lastError = 'Device opened but the connect request could not be sent to it, or the device was closed';
            }
            // Never leave a device open that didn't connect: its pending read has nothing to
            // wait for, and keeps the process from exiting. Also ends the reconnect polling
            // that a failed write starts. A handle opened by a newer connect() is not ours.
            if (this.device === device || !this.device) {
                this.close();
            }
            return '';
        });
    }
    // Resolves true when the board confirms the connection. Other lines are skipped: the
    // board may still be streaming a page left open by an earlier session. endsWith,
    // because the first line received can start with the tail of a cut-off one.
    waitForConnectReply(timeoutMs) {
        return new Promise((resolve) => {
            const finish = (value) => {
                clearTimeout(timer);
                this.handshakeEmitter.off('line', onLine);
                resolve(value);
            };
            const onLine = (line) => {
                if (line.endsWith(CONNECTED_MESSAGE))
                    finish(true);
            };
            const timer = setTimeout(() => finish(false), timeoutMs);
            this.handshakeEmitter.on('line', onLine);
        });
    }
    // Restarts the board and waits for it to come back on the USB bus. Resolves false if
    // the board didn't act on the request. Uses a handle of its own, as it has to work
    // when connect() doesn't.
    reset() {
        return __awaiter(this, void 0, void 0, function* () {
            this.close();
            const path = findConfigDevicePath();
            if (!path) {
                this.lastError = 'PinOne device not found on the USB bus';
                return false;
            }
            let gone = false;
            let device;
            try {
                device = new HID.HID(path);
            }
            catch (err) {
                this.lastError = err instanceof Error ? err.message : String(err);
                return false;
            }
            this.resetDevice = device;
            // The read fails as soon as the board drops off the bus
            device.on('data', () => undefined);
            device.on('error', () => { gone = true; });
            try {
                // Outputs off first: expansion boards hold their outputs through a board reset
                for (const request of [[0, 250, models_1.ADMIN.OFF], RESET_REQUEST]) {
                    try {
                        device.write(buildOutputReport(request));
                    }
                    catch (err) {
                        console.warn('[HidBoard] Reset write failed:', err);
                    }
                    yield sleep(200);
                }
                const deadline = Date.now() + RESET_LEAVE_TIMEOUT_MS;
                while (!gone && Date.now() < deadline) {
                    yield sleep(100);
                    if (!findConfigDevicePath())
                        gone = true;
                }
            }
            finally {
                this.closeResetDevice();
            }
            if (!gone) {
                this.lastError = 'The board did not act on the reset request';
                return false;
            }
            if (!(yield waitForConfigDevice())) {
                this.lastError = 'The board did not come back after the reset';
                return false;
            }
            this.lastError = '';
            return true;
        });
    }
    closeResetDevice() {
        const device = this.resetDevice;
        this.resetDevice = undefined;
        try {
            device === null || device === void 0 ? void 0 : device.close();
        }
        catch (err) {
            console.error('[HidBoard] Error closing device after reset:', err);
        }
    }
    enableAdminFunction(admin) {
        return __awaiter(this, void 0, void 0, function* () {
            if (this.writingConfig)
                return false;
            return this.sendAdmin(admin);
        });
    }
    sendAdmin(admin) {
        return __awaiter(this, void 0, void 0, function* () {
            this.sendReport([0, 250, admin, 0, 0, 0, 0, 0, 0]);
            yield new Promise((resolve) => setTimeout(resolve, 100));
            return true;
        });
    }
    sendOutputValue(output, value) {
        this.sendReport([0, 252, output, value, 0, 0, 0, 0, 0]);
    }
    sendLedFrames(frames) {
        return __awaiter(this, void 0, void 0, function* () {
            for (let i = 0; i < frames.length; i++) {
                if (!this.device || this.writingConfig)
                    return false;
                this.sendReport(frames[i]);
                // A write blocks for about 1 ms, so let the app do something else now and then
                if (i % 8 === 7)
                    yield new Promise((resolve) => setImmediate(resolve));
            }
            return !!this.device;
        });
    }
    sendBleMap(mapBytes) {
        return __awaiter(this, void 0, void 0, function* () {
            try {
                yield this.enableAdminFunction(models_1.ADMIN.SET_BLE_MAP);
                yield new Promise((resolve) => setTimeout(resolve, 100));
                const bytes = Array.from(mapBytes);
                for (let i = 0; i < bytes.length; i += PAYLOAD_SIZE) {
                    this.sendReport(bytes.slice(i, i + PAYLOAD_SIZE));
                }
            }
            catch (error) {
                return false;
            }
            return true;
        });
    }
    sendConfig(config) {
        return __awaiter(this, void 0, void 0, function* () {
            const MAX_ATTEMPTS = 3;
            for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
                const result = yield this.sendConfigOnce(config);
                if (result === 'saved')
                    return true;
                console.error(`[HidBoard] Config save attempt ${attempt}/${MAX_ATTEMPTS} failed: ${result}`);
                if (!this.device)
                    return false;
                if (result === 'timeout') {
                    // The board's own per-byte read timeout is 5s; wait it out so it is
                    // back to listening for commands before we try again.
                    yield new Promise((resolve) => setTimeout(resolve, 5500));
                }
            }
            return false;
        });
    }
    // One attempt at a config transfer. Resolves with the board's verdict:
    // 'saved' (R,S), 'rejected' (R,E), or 'timeout' (no reply).
    sendConfigOnce(config) {
        return __awaiter(this, void 0, void 0, function* () {
            try {
                // Stop whatever the board is streaming (accelerometer, buttons, ...) and
                // wait until it has actually gone quiet before starting, so the transfer
                // isn't competing with a chatty stream. The page restarts its own stream
                // when it sees the board's "saved" reply.
                this.quiet = true;
                this.writingConfig = true;
                yield this.sendAdmin(models_1.ADMIN.OFF);
                yield this.waitForQuiet(150, 1500);
                yield this.sendAdmin(models_1.ADMIN.GET_CONFIG);
                yield new Promise((resolve) => setTimeout(resolve, 100));
                const bytes = Array.from(config);
                for (let i = 0; i < bytes.length; i += PAYLOAD_SIZE) {
                    this.sendReport(bytes.slice(i, i + PAYLOAD_SIZE));
                    // Small pacing delay as cheap insurance against USB stack
                    // hiccups; the firmware's 1024-byte RX queue doesn't strictly
                    // require it, but it's negligible cost for a ~10-report transfer.
                    yield new Promise((resolve) => setTimeout(resolve, 5));
                }
            }
            catch (error) {
                return 'error';
            }
            finally {
                // Reopen the data path so the board's reply reaches the app
                this.quiet = false;
                this.writingConfig = false;
            }
            return this.waitForSaveReply(7000);
        });
    }
    // Resolves once no report has arrived for `quietMs` (or after `maxMs`).
    waitForQuiet(quietMs, maxMs) {
        return __awaiter(this, void 0, void 0, function* () {
            const start = Date.now();
            while (Date.now() - start < maxMs) {
                if (Date.now() - this.lastReportTime >= quietMs)
                    return;
                yield new Promise((resolve) => setTimeout(resolve, 25));
            }
        });
    }
    waitForSaveReply(timeoutMs) {
        return new Promise((resolve) => {
            const finish = (value) => {
                clearTimeout(timer);
                this.handshakeEmitter.off('line', onLine);
                resolve(value);
            };
            const onLine = (line) => {
                if (line === 'R,S')
                    finish('saved');
                else if (line === 'R,E')
                    finish('rejected');
            };
            const timer = setTimeout(() => finish('timeout'), timeoutMs);
            this.handshakeEmitter.on('line', onLine);
        });
    }
    close() {
        this.stopReconnectLoop();
        this.closeResetDevice();
        if (this.device) {
            try {
                this.device.close();
            }
            catch (err) {
                console.error('[HidBoard] Error closing device:', err);
            }
        }
        this.device = undefined;
        this.path = '';
    }
}
exports.HidBoard = HidBoard;
HidBoard.RECONNECT_INTERVAL_MS = 3000;
//# sourceMappingURL=hidBoard.js.map