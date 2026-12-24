#ifndef GAMEPAD_DESCRIPTOR_H
#define GAMEPAD_DESCRIPTOR_H

#include <stdint.h>
#include <string.h>

// Builds the USB joystick's HID report descriptor (report ID 1).
//
// It is built at boot rather than being a constant because the axes that carry the
// nudge declare what their counts mean: PHYSICAL_MINIMUM/MAXIMUM and UNIT give the
// acceleration at full scale, which depends on the accelerometer settings, and the
// nudge can be assigned to any of the axes. The values sent are not affected, so a
// host that ignores the units sees the same axes as before.
// See https://github.com/philipellisis/PinOne/issues/5
//
// The report layout is fixed and must match HID_GamepadReport_Data_t in UsbHid.h.
//
// Kept free of Arduino includes so it can be compiled and checked on a PC.

// Axis numbers, as used by MinimalGamepad::setAxis() and the usb...Axis settings
enum GamepadAxis : uint8_t {
    GAMEPAD_AXIS_X = 0,
    GAMEPAD_AXIS_Y = 1,
    GAMEPAD_AXIS_Z = 2,
    GAMEPAD_AXIS_RX = 3,
    GAMEPAD_AXIS_RY = 4,
    GAMEPAD_AXIS_RZ = 5,
    GAMEPAD_AXIS_COUNT = 6
};

static const uint8_t GAMEPAD_DESCRIPTOR_BUTTONS[] = {
    0x05, 0x01,                    /* USAGE_PAGE (Generic Desktop) */
    0x09, 0x04,                    /* USAGE (Joystick) */
    0xa1, 0x01,                    /* COLLECTION (Application) */
    0x85, 0x01,                    /*   REPORT_ID (1) */
    /* 32 Buttons */
    0x05, 0x09,                    /*   USAGE_PAGE (Button) */
    0x19, 0x01,                    /*   USAGE_MINIMUM (Button 1) */
    0x29, 0x20,                    /*   USAGE_MAXIMUM (Button 32) */
    0x15, 0x00,                    /*   LOGICAL_MINIMUM (0) */
    0x25, 0x01,                    /*   LOGICAL_MAXIMUM (1) */
    0x75, 0x01,                    /*   REPORT_SIZE (1) */
    0x95, 0x20,                    /*   REPORT_COUNT (32) */
    0x81, 0x02,                    /*   INPUT (Data,Var,Abs) */
    /* 6 16bit Axes, added by buildGamepadDescriptor() */
    0x05, 0x01,                    /*   USAGE_PAGE (Generic Desktop) */
    0xa1, 0x00,                    /*   COLLECTION (Physical) */
    0x16, 0x00, 0x80,              /*     LOGICAL_MINIMUM (-32768) */
    0x26, 0xFF, 0x7F,              /*     LOGICAL_MAXIMUM (32767) */
    0x75, 0x10,                    /*     REPORT_SIZE (16) */
    0x95, 0x01,                    /*     REPORT_COUNT (1) */
};

static const uint8_t GAMEPAD_DESCRIPTOR_HATS[] = {
    0xc0,                          /*   END_COLLECTION */
    /* 2 Hat Switches */
    0x05, 0x01,                    /*   USAGE_PAGE (Generic Desktop) */
    0x09, 0x39,                    /*   USAGE (Hat switch) */
    0x09, 0x39,                    /*   USAGE (Hat switch) */
    0x15, 0x01,                    /*   LOGICAL_MINIMUM (1) */
    0x25, 0x08,                    /*   LOGICAL_MAXIMUM (8) */
    0x35, 0x00,                    /*   PHYSICAL_MINIMUM (0) */
    0x46, 0x3B, 0x01,              /*   PHYSICAL_MAXIMUM (315) */
    0x65, 0x14,                    /*   UNIT (Eng Rot: Degree) */
    0x75, 0x04,                    /*   REPORT_SIZE (4) */
    0x95, 0x02,                    /*   REPORT_COUNT (2) */
    0x81, 0x42,                    /*   INPUT (Data,Var,Abs,Null) */
    0xc0                           /* END_COLLECTION */
};

// The longest an axis can be: usage 2, physical min/max 6, unit 3, input 2, and the
// items that clear the units again 6
static const uint16_t GAMEPAD_DESCRIPTOR_MAX_LEN =
    sizeof(GAMEPAD_DESCRIPTOR_BUTTONS) + GAMEPAD_AXIS_COUNT * 19 + sizeof(GAMEPAD_DESCRIPTOR_HATS);

// fullScaleCmPerSec2[axis] is the acceleration an axis value of 32767 stands for, in
// cm/s^2, or 0 for an axis that doesn't carry acceleration. Returns the length written.
inline uint16_t buildGamepadDescriptor(uint8_t* out, const int16_t fullScaleCmPerSec2[GAMEPAD_AXIS_COUNT]) {
    // The order of the axes in the report, with their HID usages
    static const struct { uint8_t axis; uint8_t usage; } REPORT_ORDER[GAMEPAD_AXIS_COUNT] = {
        {GAMEPAD_AXIS_X, 0x30},  {GAMEPAD_AXIS_Y, 0x31}, {GAMEPAD_AXIS_RX, 0x33},
        {GAMEPAD_AXIS_RY, 0x34}, {GAMEPAD_AXIS_Z, 0x32}, {GAMEPAD_AXIS_RZ, 0x35},
    };

    uint8_t* p = out;
    memcpy(p, GAMEPAD_DESCRIPTOR_BUTTONS, sizeof(GAMEPAD_DESCRIPTOR_BUTTONS));
    p += sizeof(GAMEPAD_DESCRIPTOR_BUTTONS);

    for (const auto& entry : REPORT_ORDER) {
        const int16_t high = fullScaleCmPerSec2[entry.axis];
        const bool hasUnit = high > 0;

        *p++ = 0x09; *p++ = entry.usage;        // USAGE
        if (hasUnit) {
            const uint16_t low = (uint16_t)-high;
            *p++ = 0x36; *p++ = low & 0xFF; *p++ = low >> 8;    // PHYSICAL_MINIMUM
            *p++ = 0x46; *p++ = high & 0xFF; *p++ = high >> 8;  // PHYSICAL_MAXIMUM
            // UNIT: SI Linear, length^1 * time^-2. HID's SI length is the centimetre,
            // so this is cm/s^2 and UNIT_EXPONENT stays at its default of 0.
            *p++ = 0x66; *p++ = 0x11; *p++ = 0xE0;
        }
        *p++ = 0x81; *p++ = 0x02;               // INPUT (Data,Var,Abs)
        if (hasUnit) {
            // These items stay in force until changed, so clear them for the next axis
            *p++ = 0x35; *p++ = 0x00;           // PHYSICAL_MINIMUM (0)
            *p++ = 0x45; *p++ = 0x00;           // PHYSICAL_MAXIMUM (0): same as logical
            *p++ = 0x65; *p++ = 0x00;           // UNIT (None)
        }
    }

    memcpy(p, GAMEPAD_DESCRIPTOR_HATS, sizeof(GAMEPAD_DESCRIPTOR_HATS));
    p += sizeof(GAMEPAD_DESCRIPTOR_HATS);
    return p - out;
}

#endif
