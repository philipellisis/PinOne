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
exports.isPinOneSerialPort = isPinOneSerialPort;
exports.triggerBootloaderReset = triggerBootloaderReset;
const serialport_1 = require("serialport");
const pinOneUsbIds_1 = require("./pinOneUsbIds");
// Matches a serialport PortInfo entry against the PinOne's running-firmware
// VID/PID (normal or XInput mode). Only the application firmware's COM port matches this — the ROM
// bootloader enumerates under Espressif's own VID/PID, so this can't be used
// to find the port once the device has reset into bootloader mode.
function isPinOneSerialPort(port) {
    return !!port.vendorId && !!port.productId &&
        port.vendorId.toUpperCase() === pinOneUsbIds_1.PINONE_VENDOR_ID_HEX &&
        pinOneUsbIds_1.PINONE_USB_PRODUCT_IDS_HEX.includes(port.productId.toUpperCase());
}
/**
 * Triggers the ESP32-S3 ROM bootloader via the classic 1200-baud touch on
 * the board's USB CDC port, then waits for the bootloader's own COM port to
 * enumerate. This is inherently serial-specific (esptool needs a real COM
 * port to flash over) and unrelated to the HID admin/config channel, so it
 * lives standalone rather than on any IBoard implementation.
 * @param port - The COM port to trigger the reset on, or "Auto" (or any
 *               path that doesn't currently exist) to have it resolved by
 *               searching for the PinOne's VID/PID first
 * @returns Promise resolving to the bootloader port path, or "" if the
 *          PinOne's port couldn't be resolved or no bootloader port
 *          appeared within the timeout
 */
function triggerBootloaderReset(port) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a;
        const portsBefore = yield serialport_1.SerialPort.list();
        const portPaths = portsBefore.map((p) => p.path);
        // "Auto" (or any stale/unknown path) isn't something we can open — find
        // the board's real port by VID/PID instead of trying to open it literally.
        const triggerPortPath = portPaths.includes(port) ? port : (_a = portsBefore.find(isPinOneSerialPort)) === null || _a === void 0 ? void 0 : _a.path;
        if (!triggerPortPath) {
            console.log('Could not locate PinOne board by VID/PID to trigger bootloader reset');
            return '';
        }
        console.log('Triggering ESP32S3 bootloader on port:', triggerPortPath);
        // Open at 1200 baud to trigger ESP32S3 bootloader reset.
        // The device reboots fast enough that the USB CDC device can disappear
        // before open() completes, so an error here is expected and harmless.
        const triggerPort = new serialport_1.SerialPort({ path: triggerPortPath, baudRate: 1200, autoOpen: false });
        yield new Promise((resolve) => {
            triggerPort.open((err) => {
                if (err)
                    console.log('Bootloader trigger open result (expected if device rebooted quickly):', err);
                resolve(); // always continue regardless of error
            });
        });
        yield new Promise(resolve => setTimeout(resolve, 100));
        yield new Promise((resolve) => {
            if (triggerPort.isOpen) {
                triggerPort.close(() => resolve());
            }
            else {
                resolve();
            }
        });
        // Wait for device to reappear in bootloader mode (up to 15 seconds)
        for (let counter = 0; counter < 50; counter++) {
            yield new Promise(resolve => setTimeout(resolve, 300));
            const newPorts = yield serialport_1.SerialPort.list();
            for (const sp of newPorts) {
                if (!portPaths.includes(sp.path)) {
                    console.log('found bootloader port:', sp.path);
                    return sp.path;
                }
            }
        }
        return '';
    });
}
//# sourceMappingURL=serialPort.js.map