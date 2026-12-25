#include "UsbHid.h"
#include "Enums.h"
#include "XInput.h"
#include "GamepadDescriptor.h"
#include "Globals.h"
#include "esp32-hal-tinyusb.h"
#include <new>
#include <string.h>

// HID Report Descriptor for Boot Keyboard (identical to V1)
static const uint8_t _hidReportDescriptorKeyboard[] = {
    0x05, 0x01,                    // USAGE_PAGE (Generic Desktop)
    0x09, 0x06,                    // USAGE (Keyboard)
    0xa1, 0x01,                    // COLLECTION (Application)
    0x85, 0x03,                    //   REPORT_ID (3)

    // Modifiers
    0x05, 0x07,                    //   USAGE_PAGE (Keyboard)
    0x19, 0xe0,                    //   USAGE_MINIMUM (Keyboard LeftControl)
    0x29, 0xe7,                    //   USAGE_MAXIMUM (Keyboard Right GUI)
    0x15, 0x00,                    //   LOGICAL_MINIMUM (0)
    0x25, 0x01,                    //   LOGICAL_MAXIMUM (1)
    0x75, 0x01,                    //   REPORT_SIZE (1)
    0x95, 0x08,                    //   REPORT_COUNT (8)
    0x81, 0x02,                    //   INPUT (Data,Var,Abs)

    // Reserved
    0x95, 0x01,                    //   REPORT_COUNT (1)
    0x75, 0x08,                    //   REPORT_SIZE (8)
    0x81, 0x03,                    //   INPUT (Cnst,Var,Abs)

    // LEDs
    0x95, 0x05,                    //   REPORT_COUNT (5)
    0x75, 0x01,                    //   REPORT_SIZE (1)
    0x05, 0x08,                    //   USAGE_PAGE (LEDs)
    0x19, 0x01,                    //   USAGE_MINIMUM (Num Lock)
    0x29, 0x05,                    //   USAGE_MAXIMUM (Kana)
    0x91, 0x02,                    //   OUTPUT (Data,Var,Abs)

    // LED padding
    0x95, 0x01,                    //   REPORT_COUNT (1)
    0x75, 0x03,                    //   REPORT_SIZE (3)
    0x91, 0x03,                    //   OUTPUT (Cnst,Var,Abs)

    // Key codes
    0x95, 0x06,                    //   REPORT_COUNT (6)
    0x75, 0x08,                    //   REPORT_SIZE (8)
    0x15, 0x00,                    //   LOGICAL_MINIMUM (0)
    0x26, 0xFF, 0x00,              //   LOGICAL_MAXIMUM (255)
    0x05, 0x07,                    //   USAGE_PAGE (Keyboard)
    0x19, 0x00,                    //   USAGE_MINIMUM (Reserved (no event indicated))
    0x29, 0xFF,                    //   USAGE_MAXIMUM (255, covers F13-F24 at 0x68-0x73)
    0x81, 0x00,                    //   INPUT (Data,Ary,Abs)

    0xc0                           // END_COLLECTION
};

// HID Report Descriptor for Consumer Control (identical to V1)
static const uint8_t _hidReportDescriptorConsumer[] = {
    0x05, 0x0c,                    // USAGE_PAGE (Consumer Devices)
    0x09, 0x01,                    // USAGE (Consumer Control)
    0xa1, 0x01,                    // COLLECTION (Application)
    0x85, 0x02,                    //   REPORT_ID (2)
    0x15, 0x00,                    //   LOGICAL_MINIMUM (0)
    0x26, 0xFF, 0x03,              //   LOGICAL_MAXIMUM (1023)
    0x19, 0x00,                    //   USAGE_MINIMUM (Unassigned)
    0x2A, 0xFF, 0x03,              //   USAGE_MAXIMUM (0x03FF)
    0x75, 0x10,                    //   REPORT_SIZE (16)
    0x95, 0x01,                    //   REPORT_COUNT (1)
    0x81, 0x00,                    //   INPUT (Data,Ary,Abs)
    0xc0                           // END_COLLECTION
};

// Normal mode's whole report descriptor: joystick (built at boot, see
// GamepadDescriptor.h), then consumer control and keyboard
static uint8_t s_reportDescriptor[GAMEPAD_DESCRIPTOR_MAX_LEN + sizeof(_hidReportDescriptorConsumer) +
                                  sizeof(_hidReportDescriptorKeyboard)];
static uint16_t s_reportDescriptorLen = 0;

static USBHID HID;
USBCDC ComSerial;

// The constructor adds the channel's collection to the report descriptor, so it is
// created in usbHidSetup(), where the order can be chosen, and not as a plain global.
alignas(ConfigHidChannel) static uint8_t s_hidConfigStorage[sizeof(ConfigHidChannel)];
ConfigHidChannel& HidConfig = *reinterpret_cast<ConfigHidChannel*>(s_hidConfigStorage);

static void createHidConfig() {
    new (s_hidConfigStorage) ConfigHidChannel(63, true);
}

HidPrintBuffer ConfigOut;

// =====================================================================
// ConfigHidChannel Implementation
// =====================================================================

// An admin RESET command (see Communication) with the unused bytes filled in. The text
// is there because config transfers pass through here as raw bytes, and must not be
// able to restart the board by chance. Keep in step with the config tool's hidBoard.ts.
static const uint8_t RESET_REQUEST[9] = {0, 250, RESET, 'R', 'E', 'S', 'E', 'T', '!'};

void ConfigHidChannel::_onOutput(uint8_t report_id, const uint8_t* buffer, uint16_t len) {
    if (report_id == HID_REPORT_ID_VENDOR && len >= sizeof(RESET_REQUEST) &&
        memcmp(buffer, RESET_REQUEST, sizeof(RESET_REQUEST)) == 0) {
        esp_restart();
    }
    USBHIDVendor::_onOutput(report_id, buffer, len);
}

// =====================================================================
// HidPrintBuffer Implementation
// =====================================================================

size_t HidPrintBuffer::write(uint8_t c) {
    if (_len < sizeof(_buf)) {
        _buf[_len++] = c;
    }
    return 1;
}

size_t HidPrintBuffer::write(const uint8_t* buffer, size_t size) {
    size_t n = size;
    if (_len + n > sizeof(_buf)) {
        n = sizeof(_buf) - _len;
    }
    memcpy(_buf + _len, buffer, n);
    _len += n;
    return size;
}

volatile uint32_t g_lastVendorTxMs = 0;

void HidPrintBuffer::flush() {
    if (_dev && _len) {
        g_lastVendorTxMs = millis();
        _dev->write(_buf, _len);
        g_lastVendorTxMs = millis();
    }
    _len = 0;
}

// =====================================================================
// MinimalGamepad Implementation (TinyUSB)
// =====================================================================

MinimalGamepad::MinimalGamepad() : _hid(), _ready(false) {
}

void MinimalGamepad::begin() {
    memset(&_report, 0, sizeof(_report));
    _ready = true;
}

// In XInput mode the joystick collection is left out (the XInput interface
// replaces it), keeping the consumer and keyboard collections and their IDs
static const uint16_t XINPUT_MODE_DESCRIPTOR_LEN =
    sizeof(_hidReportDescriptorConsumer) + sizeof(_hidReportDescriptorKeyboard);

static bool s_xinputMode = false;

bool usbXInputActive() {
    return s_xinputMode;
}

// Declares the acceleration each nudge axis stands for. This follows the settings the
// board started with: the host reads the descriptor once, when the board connects, so
// a changed axis, range or Max value is only declared after a restart.
static void buildReportDescriptor() {
    int16_t fullScale[GAMEPAD_AXIS_COUNT] = {0};
    if (config.accelerometer > 0) {
        fullScale[config.usbNudgeXAxis] = accel.getFullScaleCmPerSec2(config.accelerometerMax);
        fullScale[config.usbNudgeYAxis] = accel.getFullScaleCmPerSec2(config.accelerometerMaxY);
    }
    uint8_t* p = s_reportDescriptor;
    p += buildGamepadDescriptor(p, fullScale);
    memcpy(p, _hidReportDescriptorConsumer, sizeof(_hidReportDescriptorConsumer));
    p += sizeof(_hidReportDescriptorConsumer);
    memcpy(p, _hidReportDescriptorKeyboard, sizeof(_hidReportDescriptorKeyboard));
    p += sizeof(_hidReportDescriptorKeyboard);
    s_reportDescriptorLen = p - s_reportDescriptor;
}

uint16_t MinimalGamepad::_onGetDescriptor(uint8_t* buffer) {
    if (s_xinputMode) {
        memcpy(buffer, _hidReportDescriptorConsumer, sizeof(_hidReportDescriptorConsumer));
        memcpy(buffer + sizeof(_hidReportDescriptorConsumer), _hidReportDescriptorKeyboard,
               sizeof(_hidReportDescriptorKeyboard));
        return XINPUT_MODE_DESCRIPTOR_LEN;
    }
    memcpy(buffer, s_reportDescriptor, s_reportDescriptorLen);
    return s_reportDescriptorLen;
}

bool MinimalGamepad::stageAxis(uint8_t axis, int16_t value) {
    switch (axis) {
        case GAMEPAD_AXIS_X: _report.xAxis = value; break;
        case GAMEPAD_AXIS_Y: _report.yAxis = value; break;
        case GAMEPAD_AXIS_Z: _report.zAxis = value; break;
        case GAMEPAD_AXIS_RX: _report.rxAxis = value; break;
        case GAMEPAD_AXIS_RY: _report.ryAxis = value; break;
        case GAMEPAD_AXIS_RZ: _report.rzAxis = value; break;
        default: return false;
    }
    return true;
}

void MinimalGamepad::setAxis(uint8_t axis, int16_t value) {
    if (stageAxis(axis, value)) write();
}

void MinimalGamepad::resetAxes() {
    _report.xAxis = 0;
    _report.yAxis = 0;
    _report.zAxis = 0;
    _report.rxAxis = 0;
    _report.ryAxis = 0;
    _report.rzAxis = 0;
}

void MinimalGamepad::press(uint8_t button) {
    if (button >= 1 && button <= 32) {
        _report.buttons |= (1UL << (button - 1));
        write();
    }
}

void MinimalGamepad::release(uint8_t button) {
    if (button >= 1 && button <= 32) {
        _report.buttons &= ~(1UL << (button - 1));
        write();
    }
}

// A report that could not be sent (the USB endpoint was busy for too long) used to
// be lost for good, so the host kept the previous state, for example a button still
// pressed. The report is now kept dirty until a send succeeds, and refreshed regularly.
static const uint32_t HID_REFRESH_MS = 500;
static const uint32_t HID_RETRY_MS = 20;
// Same wait as a normal send. A shorter one abandoned reports that were still in flight,
// which made the next sender (for example the config reply) fail at once with "not ready".
static const uint32_t HID_RETRY_TIMEOUT_MS = 100;
static const uint32_t HID_VENDOR_QUIET_MS = 400;

// true while the periodic refresh must stay out of the way. Retries of a failed report
// still go ahead: SendReport() serialises them with the config replies on its own mutex,
// and the config tool's monitor screens send often enough that a gated retry never ran.
static bool vendorBusy() {
    return millis() - g_lastVendorTxMs < HID_VENDOR_QUIET_MS;
}

bool MinimalGamepad::sendNow(uint32_t timeoutMs) {
    // No joystick collection in XInput mode: the report is kept but never sent
    if (s_xinputMode) {
        _dirty = false;
        return true;
    }
    _lastTry = millis();
    bool ok = HID.SendReport(1, &_report, sizeof(_report), timeoutMs);
    _dirty = !ok;
    if (ok) _lastSent = _lastTry;
    return ok;
}

bool MinimalGamepad::write() {
    if (!_ready) return false;
    return sendNow(100);
}

bool MinimalGamepad::clearButtons() {
    if (_report.buttons == 0) return false;
    _report.buttons = 0;
    write();
    return true;
}

void MinimalGamepad::service() {
    if (!_ready || s_xinputMode) return;
    uint32_t now = millis();
    if (_dirty) {
        if (now - _lastTry >= HID_RETRY_MS) sendNow(HID_RETRY_TIMEOUT_MS);
    } else if (!vendorBusy() && now - _lastSent >= HID_REFRESH_MS) {
        sendNow(HID_RETRY_TIMEOUT_MS);
    }
}

// =====================================================================
// BootKeyboardClass Implementation (TinyUSB)
// =====================================================================

BootKeyboardClass::BootKeyboardClass() {
    memset(_keyReport, 0, sizeof(_keyReport));
}

void BootKeyboardClass::begin() {
    memset(_keyReport, 0, sizeof(_keyReport));
}

void BootKeyboardClass::press(uint8_t key) {
    // Handle modifier keys
    if (key >= 0xE0 && key <= 0xE7) {
        _keyReport[0] |= (1 << (key - 0xE0));
    } else {
        // Check if key is already pressed
        for (uint8_t i = 2; i < 8; i++) {
            if (_keyReport[i] == key) {
                return;
            }
        }
        // Find empty slot for regular key
        for (uint8_t i = 2; i < 8; i++) {
            if (_keyReport[i] == 0) {
                _keyReport[i] = key;
                break;
            }
        }
    }
    sendReport();
}

void BootKeyboardClass::release(uint8_t key) {
    // Handle modifier keys
    if (key >= 0xE0 && key <= 0xE7) {
        _keyReport[0] &= ~(1 << (key - 0xE0));
    } else {
        // Remove regular key
        for (uint8_t i = 2; i < 8; i++) {
            if (_keyReport[i] == key) {
                _keyReport[i] = 0;
                break;
            }
        }
    }
    sendReport();
}

bool BootKeyboardClass::sendNow(uint32_t timeoutMs) {
    _lastTry = millis();
    bool ok = HID.SendReport(3, _keyReport, sizeof(_keyReport), timeoutMs);
    _dirty = !ok;
    if (ok) _lastSent = _lastTry;
    return ok;
}

void BootKeyboardClass::sendReport() {
    sendNow(100);
}

bool BootKeyboardClass::releaseAll() {
    bool held = false;
    for (uint8_t i = 0; i < sizeof(_keyReport); i++) {
        if (_keyReport[i]) held = true;
        _keyReport[i] = 0;
    }
    if (held) sendReport();
    return held;
}

void BootKeyboardClass::service() {
    uint32_t now = millis();
    if (_dirty) {
        if (now - _lastTry >= HID_RETRY_MS) sendNow(HID_RETRY_TIMEOUT_MS);
    } else if (!vendorBusy() && now - _lastSent >= HID_REFRESH_MS) {
        sendNow(HID_RETRY_TIMEOUT_MS);
    }
}

// =====================================================================
// SingleConsumerClass Implementation (TinyUSB)
// =====================================================================

SingleConsumerClass::SingleConsumerClass() : _consumerReport(0) {
}

void SingleConsumerClass::begin() {
    _consumerReport = 0;
}

bool SingleConsumerClass::sendNow(uint32_t timeoutMs) {
    uint8_t report[2] = {(uint8_t)(_consumerReport & 0xFF), (uint8_t)(_consumerReport >> 8)};
    _lastTry = millis();
    bool ok = HID.SendReport(2, report, sizeof(report), timeoutMs);
    _dirty = !ok;
    if (ok) _lastSent = _lastTry;
    return ok;
}

bool SingleConsumerClass::releaseAll() {
    if (_consumerReport == 0) return false;
    _consumerReport = 0;
    sendNow(100);
    return true;
}

void SingleConsumerClass::service() {
    uint32_t now = millis();
    if (_dirty) {
        if (now - _lastTry >= HID_RETRY_MS) sendNow(HID_RETRY_TIMEOUT_MS);
    } else if (!vendorBusy() && now - _lastSent >= HID_REFRESH_MS) {
        sendNow(HID_RETRY_TIMEOUT_MS);
    }
}

void SingleConsumerClass::press(uint16_t key) {
    _consumerReport = key;
    sendNow(100);
}

void SingleConsumerClass::release(uint16_t key) {
    if (_consumerReport == key) {
        _consumerReport = 0;
        sendNow(100);
    }
}

// =====================================================================
// Global instances
// =====================================================================

MinimalGamepad Gamepad1;
BootKeyboardClass BootKeyboard;
SingleConsumerClass SingleConsumer;

void usbHidSetup(bool xinput) {
    s_xinputMode = xinput;
    buildReportDescriptor();
    // Collections go in the report descriptor in the order they are added. The joystick
    // has to be first: macOS takes the device's primary usage from the first collection,
    // and SDL (so VPX) ignores a device whose primary usage isn't a joystick or gamepad.
    // See https://github.com/philipellisis/PinOne/issues/14
    // XInput mode has no joystick collection, so it keeps the order it always had:
    // Windows ties its drivers to a collection's position.
    if (xinput) {
        createHidConfig();
        HID.addDevice(&Gamepad1, XINPUT_MODE_DESCRIPTOR_LEN);
    } else {
        HID.addDevice(&Gamepad1, s_reportDescriptorLen);
        createHidConfig();
    }
    USB.VID(0x39F5);  // Cleveland Software Design's assigned USB-IF vendor ID
    if (xinput) {
        XInputPad.setup();
        USB.PID(PINONE_XINPUT_PID);
        // 2.1 makes Windows read the BOS and Microsoft OS 2.0 descriptors, which
        // bind its Xbox driver to the XInput interface (see XInput.h)
        USB.usbVersion(0x0210);
        USB.productName("PinOne Ultra XInput");
    } else {
        // NOTE: Windows caches DirectInput calibration/layout per VID+PID under
        // HKCU\...\MediaProperties\PrivateProperties\DirectInput\VID_xxxx&PID_xxxx.
        // So bump this PID when the HID report descriptor changes, or Windows can reuse
        // a stale cache (see "USB Product ID" in README.md for what else has to change).
        USB.PID(PINONE_USB_PID);
        USB.productName("PinOne Ultra");
    }
    USB.manufacturerName("PinOne");
    USB.serialNumber("PinOne-Ultra-0001");  // stable ID so Windows stops re-enumerating per port
    // DOF sends the LEDs of a whole strip before it waits for an answer, see LedStrips
    ComSerial.setRxBufferSize(4096);
    ComSerial.begin(9600);  // register CDC before USB.begin()
}

// Windows and SDL (so Steam too) show a composite device's HID interface name, not
// the product name, and the ESP32 core hardcodes that to "TinyUSB HID" with no API
// to change it. USB.begin() has just built the configuration descriptor, so point
// its HID interfaces at our own string. The host can't have read it yet: it must
// wait at least 100 ms after the board attaches.
//
// SDL puts a checksum of "<manufacturer> <this name>" in the controller's GUID, so
// changing either one also means changing the Steam mapping in the config tool
// (steam-config.component.ts) and breaks the mappings customers have saved.
static void nameHidInterfaces(const char* name) {
    uint8_t* desc = const_cast<uint8_t*>(tud_descriptor_configuration_cb(0));
    if (!desc) return;
    uint8_t index = tinyusb_add_string_descriptor(name);
    if (!index) return;
    uint16_t total = desc[2] | (desc[3] << 8);  // wTotalLength
    for (uint16_t i = 0; i + 1 < total && desc[i] >= 2; i += desc[i]) {
        if (desc[i + 1] == TUSB_DESC_INTERFACE && i + 8 < total && desc[i + 5] == TUSB_CLASS_HID) {
            desc[i + 8] = index;  // iInterface
        }
    }
}

void usbHidStart() {
    nameHidInterfaces("PinOne Ultra");  // first, before the host reads the descriptors
    HID.begin();
    Gamepad1.begin();
    BootKeyboard.begin();
    SingleConsumer.begin();
    // must precede begin(); begin() only applies its 256-byte default if unset.
    // A report from the PC is 63 bytes, so this holds about 65 of them; when the queue
    // is full the rest of a report is dropped, which used to desynchronise the parser.
    HidConfig.setRxBufferSize(4096);
    HidConfig.begin();
    ConfigOut.begin(&HidConfig);
}
