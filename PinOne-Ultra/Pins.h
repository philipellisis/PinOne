#ifndef PINS_H
#define PINS_H

// =============================================================================
// PinOne Ultra - ESP32-S3 Pin Definitions
// =============================================================================
// Target: ESP32-S3-MINI-1-N8 (8 MB flash, no PSRAM)
// Avoided: GPIO 0 (strapping: boot mode); GPIO 27-32 (flash)
// USB D+/D- are fixed at GPIO 19/20 (USB-OTG)

// --- Shift Register (Button Input) ---
#define PIN_SHIFT_DATA    4   // Serial data from shift register (QH)
#define PIN_SHIFT_CLOCK   5   // Shift register clock (CLK)
#define PIN_SHIFT_LATCH   6   // Shift register latch/load (SH/LD)

// --- I2C Bus (PCA9685 x3 + MPU6050) ---
#define PIN_I2C_SDA       8
#define PIN_I2C_SCL       9

// --- Plunger (Analog Input) ---
#define PIN_PLUNGER       7  // ADC2_CH7

// --- Direct GPIO Outputs (15 total) ---
// Outputs 0-7:  PWM via LEDC (8 channels, hardware max on ESP32-S3)
// Outputs 8-14: PWM via MCPWM (uses 7 of the 12 channels the peripheral
//               supports - 2 units x 3 timers x 2 generators - leaving
//               5 free on MCPWM_UNIT_1 for future expansion)
#define NUM_PWM_OUTPUTS   8
#define NUM_MCPWM_OUTPUTS 7
#define NUM_TOTAL_OUTPUTS 15

// --- Addressable LED strips (data lines, strip 1 to 10) ---
// 10 is also the most DOF's strip controllers support. The strips with the least to
// watch out for come first:
//  - 1, 2, 33-37: free. (33-37 are taken on modules with octal PSRAM.)
//  - 3: strapping, only selects the JTAG source and only once an eFuse is burned.
//  - 26: taken on modules with PSRAM.
//  - 46: strapping, has to be low (or floating) at reset to enter the bootloader with
//    GPIO 0. The input of a level shifter or strip is fine, a pull-up is not.
// LedStrips leaves out the ones PSRAM uses if the module has any.
#define NUM_LED_STRIPS 10
#define LED_STRIP_PINS {1, 2, 33, 34, 35, 36, 37, 3, 26, 46}

#endif
