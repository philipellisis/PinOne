"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PINONE_USB_PRODUCT_IDS_HEX = exports.PINONE_VENDOR_ID_HEX = exports.PINONE_USB_PRODUCT_IDS = exports.PINONE_XINPUT_PRODUCT_ID = exports.PINONE_BLE_PRODUCT_ID = exports.PINONE_OLD_PRODUCT_ID = exports.PINONE_PRODUCT_ID = exports.PINONE_VENDOR_ID = void 0;
// Shared PinOne board USB identifiers. Must match firmware UsbHid.cpp:
// USB.VID(0x39F5) / PINONE_USB_PID (0x920A). This is a single composite USB device
// (CDC serial + HID interfaces all under one VID/PID), so the same pair
// identifies both the app's HID config channel and its native COM port.
// Note: the ESP32-S3 ROM bootloader (entered via the 1200-baud touch or the
// physical reset button) enumerates under Espressif's own VID/PID, not this
// one — only the running application firmware uses it.
exports.PINONE_VENDOR_ID = 0x39F5; // Cleveland Software Design's assigned USB-IF vendor ID
exports.PINONE_PRODUCT_ID = 0x920A;
// USB product ID up to firmware 3.4.1. Still accepted, so those boards can be updated.
exports.PINONE_OLD_PRODUCT_ID = 0x9208;
// Bluetooth kept the old product ID (firmware BleController.cpp, setPnp)
exports.PINONE_BLE_PRODUCT_ID = 0x9208;
// USB XInput mode (firmware XInput.h, PINONE_XINPUT_PID): the board enumerates as an
// Xbox 360 controller under its own PID, with the same CDC port and HID config channel.
exports.PINONE_XINPUT_PRODUCT_ID = 0x9209;
// Every PID the running firmware's USB connection can have
exports.PINONE_USB_PRODUCT_IDS = [exports.PINONE_PRODUCT_ID, exports.PINONE_XINPUT_PRODUCT_ID, exports.PINONE_OLD_PRODUCT_ID];
// serialport's PortInfo reports vendorId/productId as hex strings (e.g. "39F5"),
// so precompute the matching hex form once, normalized to uppercase for
// case-insensitive comparison.
exports.PINONE_VENDOR_ID_HEX = exports.PINONE_VENDOR_ID.toString(16).toUpperCase();
exports.PINONE_USB_PRODUCT_IDS_HEX = exports.PINONE_USB_PRODUCT_IDS.map(id => id.toString(16).toUpperCase());
//# sourceMappingURL=pinOneUsbIds.js.map