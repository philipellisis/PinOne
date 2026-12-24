// Shared PinOne board USB identifiers. Must match firmware UsbHid.cpp:
// USB.VID(0x39F5) / PINONE_USB_PID (0x920A). This is a single composite USB device
// (CDC serial + HID interfaces all under one VID/PID), so the same pair
// identifies both the app's HID config channel and its native COM port.
// Note: the ESP32-S3 ROM bootloader (entered via the 1200-baud touch or the
// physical reset button) enumerates under Espressif's own VID/PID, not this
// one — only the running application firmware uses it.
export const PINONE_VENDOR_ID = 0x39F5; // Cleveland Software Design's assigned USB-IF vendor ID
export const PINONE_PRODUCT_ID = 0x920A;
// USB product ID up to firmware 3.4.1. Still accepted, so those boards can be updated.
export const PINONE_OLD_PRODUCT_ID = 0x9208;
// Bluetooth kept the old product ID (firmware BleController.cpp, setPnp)
export const PINONE_BLE_PRODUCT_ID = 0x9208;
// USB XInput mode (firmware XInput.h, PINONE_XINPUT_PID): the board enumerates as an
// Xbox 360 controller under its own PID, with the same CDC port and HID config channel.
export const PINONE_XINPUT_PRODUCT_ID = 0x9209;
// Every PID the running firmware's USB connection can have
export const PINONE_USB_PRODUCT_IDS = [PINONE_PRODUCT_ID, PINONE_XINPUT_PRODUCT_ID, PINONE_OLD_PRODUCT_ID];

// serialport's PortInfo reports vendorId/productId as hex strings (e.g. "39F5"),
// so precompute the matching hex form once, normalized to uppercase for
// case-insensitive comparison.
export const PINONE_VENDOR_ID_HEX = PINONE_VENDOR_ID.toString(16).toUpperCase();
export const PINONE_USB_PRODUCT_IDS_HEX = PINONE_USB_PRODUCT_IDS.map(id => id.toString(16).toUpperCase());
