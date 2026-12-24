#ifndef CONFIG_H
#define CONFIG_H
#include <Arduino.h>
#include "Enums.h"

// Number of selectable gamepad axes (see usbNudgeXAxis / bleNudgeXAxis below)
#define USB_AXIS_COUNT 5
#define BLE_AXIS_COUNT 4

// The default input profile plus up to three more
#define PROFILE_COUNT 4

// Reported to the config tool and over Bluetooth
#define FIRMWARE_VERSION "4.0.0"

class Config {

  public:
    Config();
    void saveConfig();
    void init();
    // Per-output byte, packed so a second array isn't needed to add settings:
    //  - bits 0-2 (mask 0x07): output_type (see Enums.h) - NONE/NOISY/
    //    LIGHT_SHOW_MEDIUM/LIGHT_SHOW_HIGH/SHARED
    //  - bit 3 (mask 0x08): 0 = output is PWM/dimmable (default, matches
    //    existing behavior), 1 = output is on/off only
    // Use getOutputType()/setOutputType() and isOutputPwm()/setOutputPwm()
    // below rather than reading/writing this array directly.
    unsigned char toySpecialOption[63] = {9,9,9,9,9,9,9,9,9,9,9,9,9,9,9,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0};

    unsigned char getOutputType(unsigned char outputId) const {
      return toySpecialOption[outputId] & 0x07;
    }
    void setOutputType(unsigned char outputId, unsigned char type) {
      toySpecialOption[outputId] = (toySpecialOption[outputId] & ~0x07) | (type & 0x07);
    }
    bool isOutputPwm(unsigned char outputId) const {
      return (toySpecialOption[outputId] & 0x08) == 0;
    }
    void setOutputPwm(unsigned char outputId, bool pwm) {
      if (pwm) {
        toySpecialOption[outputId] &= ~0x08;
      } else {
        toySpecialOption[outputId] |= 0x08;
      }
    }
    unsigned char turnOffState[63] = {0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,26,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0};
    unsigned char maxOutputState[63] = {255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255};
    unsigned char maxOutputTime[63] = {0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,200,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0};
    // Plunger calibration is stored in millivolts (0-3300 ADC range)
    int plungerMax = 2716;
    int plungerMin = 197;
    int plungerMid = 655;
    unsigned char solenoidButtonMap[4] = {0};
    unsigned char solenoidOutputMap[4] = {0};
    unsigned char irOutputPin = 255;
    unsigned char irButton = 255;
    unsigned char irProtocol = 0;
    uint32_t irCode = 0;
    unsigned char irBits = 0;
    // Bit 4 = pins facing up, bit 8 = mounted on side. The low two bits are the
    // legacy 90 degree orientation, now superseded by orientationRotation.
    unsigned char orientation = 0;
    // Board rotation for the X/Y axes, in 5 degree steps (0-71 = 0-355 degrees).
    // 0 = USB facing back, 18 = right, 36 = front, 54 = left.
    unsigned char orientationRotation = 0;
    // Extra rotation added to the Y (or Z, when mounted on side) axis only,
    // in 5 degree steps (0-71), to calibrate the two axes independently.
    unsigned char axisRotationOffset = 0;
    unsigned char accelerometerEprom = 0;
    unsigned char accelerometer = 1;
    unsigned char accelerometerSensitivity = 0;
    int accelerometerDeadZone = 30;
    int accelerometerTilt = 250;
    int accelerometerTiltY = 250;
    int accelerometerMax = 280;
    int accelerometerMaxY = 280;

    unsigned char plungerAverageRead = 10;
    unsigned char nightModeButton = 14;
    // Input (0-23) that acts as the shift button, 24 and up = none. While it is held,
    // inputs with a shifted action (shiftRemap below) send that instead of their own.
    // The shift button still sends its own press.
    unsigned char shiftButton = 2;

    // Button lock: ignores every button except those set in buttonLockAllowedMask
    // (bit n = button n+1) so a bump can't exit a game. Encoded like nightModeButton:
    // 0-31 = active while the button is held, 32-63 = press toggles, 64+ = disabled.
    unsigned char buttonLockButton = 255;
    // Default allowed buttons: 1,2,3,4,9,23,24
    uint32_t buttonLockAllowedMask = 0x00C0010F;
    // Runtime state, not persisted - always starts unlocked on boot.
    bool buttonLockActive = false;

    // Xbox button map, used by Bluetooth and USB XInput mode: slot each raw button
    // (0-31) reports as (0 = unmapped, 1-8 gamepad buttons, 9-12 d-pad, 13/14
    // triggers, 15 Guide (XInput only) - see BleController and XInput.cpp), and
    // the advertised Bluetooth device name (applies after a restart).
    unsigned char bleButtonMap[32] = {6,14,5,13,4,1,3,2,8,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,11,12,9,10,7,0,0,0};
    char deviceName[32] = "PinOne";
    // True once the map/name came from the main config (prefs or config tool), not
    // the legacy BleController storage. Not persisted.
    bool bleMapStored = false;
    // False = the combined keyboard + gamepad + DOF profile; true = emulate an
    // Xbox Series X controller (gamepad only; rumble drives the outputs below).
    // Only one profile is ever advertised, so this applies after a restart.
    bool bleXboxMode = false;
    // Outputs (1-based, 0 = none) the Xbox left (strong) and right (weak) rumble
    // motors drive. With bleRumblePwm the motor's 0-100% magnitude sets the output
    // level; otherwise the output turns fully on once the magnitude reaches
    // bleRumbleThreshold (1-100%).
    unsigned char bleRumbleLeftOutput = 1;
    unsigned char bleRumbleRightOutput = 2;
    bool bleRumblePwm = false;
    unsigned char bleRumbleThreshold = 1;

    // True = enumerate over USB as an XInput (Xbox 360) controller instead of the
    // HID joystick, using the Xbox button map, stick axes and rumble settings
    // above (see XInput.h). Read before USB starts, so it applies after a
    // restart; holding any button at power-up boots in normal mode instead.
    bool usbXInputMode = false;
    // The saved usbXInputMode, read straight from preferences. For setup(), which
    // has to pick the USB mode before init() runs.
    static bool storedUsbXInputMode();

    // Wi-Fi DOF: joins this network and takes output values from ArtNet (DMX over
    // UDP), e.g. libdof on a Meta Quest, where USB and Bluetooth DOF aren't
    // available. DMX channel artnetFirstChannel drives output 1, the next channel
    // output 2, and so on. See WifiDof.
    bool wifiEnabled = false;
    char wifiSsid[33] = "";      // up to 32 bytes
    char wifiPassword[65] = "";  // up to 64 bytes; never sent back to the config tool
    uint16_t artnetUniverse = 0;      // 0-32767 (ArtNet port-address: net, sub-net, universe)
    uint16_t artnetFirstChannel = 1;  // 1-512

    // Which gamepad axis each nudge/plunger signal is reported on over USB:
    // 0 = X, 1 = Y, 2 = Z, 3 = Rx, 4 = Ry (see MinimalGamepad::setAxis()).
    // Each signal needs its own axis; the config tool enforces that.
    unsigned char usbNudgeXAxis = 0;      // nudge left/right
    unsigned char usbNudgeYAxis = 1;      // nudge up/down
    unsigned char usbPlungerAxis = 2;
    unsigned char usbVelocityXAxis = 3;   // only used when accelerometerVelocityEnabled
    unsigned char usbVelocityYAxis = 4;
    // Same for the Bluetooth Xbox profile:
    // 0 = left stick X, 1 = left stick Y, 2 = right stick X, 3 = right stick Y.
    unsigned char bleNudgeXAxis = 0;
    unsigned char bleNudgeYAxis = 1;
    unsigned char blePlungerAxis = 3;

    unsigned char done = 0;
    bool nightMode = false;
    bool debug = false;
    // A config upload from the tool runs in two steps so a bad transfer never touches the
    // live config: receiveConfig() reads the whole transfer into a buffer and checks it
    // (replying R,E if it is incomplete or garbled), and only when it returns true does
    // updateConfigFromSerial() apply and save it.
    bool receiveConfig();
    void updateConfigFromSerial();
    void sendConfig();
    void setPlunger();
    void setAccelerometer();
    bool lowLatencyMode = false;
    unsigned char plungerRestingDeadZone = 161;  // mV

    unsigned char lightShowState = 1;

    // What each input (0-31) sends. Inputs 0-23 are the physical buttons; 24-31 have no
    // switch and are only pressed by plunger and tilt events. buttonRemap is the gamepad
    // button (1-32), buttonKeyboard the keyboard key (0 = none), both by input.
    unsigned char buttonKeyboard[32] = {0};
    unsigned char buttonRemap[32] = {1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32};

    // What each input sends while the shift button is held: gamepad button (1-32), or
    // 0 = no shifted action, it does the same as without shift. The keyboard key
    // (0 = none) is per profile. By default inputs 5-12 become buttons 25-32.
    unsigned char shiftRemap[32] = {0,0,0,0,25,26,27,28,29,30,31,32,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0};
    unsigned char shiftKeyboard[PROFILE_COUNT][32] = {};

    // Input (0-31) each plunger / tilt event presses, per profile, indexed by
    // input_event. 32 and up = the event does nothing.
    unsigned char eventButtons[PROFILE_COUNT][INPUT_EVENT_COUNT] = {
      {23,255,255,255,255,255,255},
      {23,255,255,255,255,255,255},
      {23,255,255,255,255,255,255},
      {23,255,255,255,255,255,255}
    };

    // Input profiles: profile 0 always uses buttonKeyboard[] above. Profiles 1-3 are
    // alternates selected with profileSwitchButton. The keyboard keys (normal and
    // shifted) and the plunger / tilt events change between profiles; the gamepad
    // button numbers, shift button and debounce are shared by all of them.
    unsigned char buttonKeyboardProfile2[32] = {0};
    unsigned char buttonKeyboardProfile3[32] = {0};
    unsigned char buttonKeyboardProfile4[32] = {0};
    // Number of additional profiles enabled beyond the default (0-3). 0 disables profile switching.
    unsigned char profileCount = 0;
    // 0-based button index that triggers profile switching (default: button 9, index 8).
    unsigned char profileSwitchButton = 8;
    // Milliseconds the switch button must be held before switching; 0 = switch immediately on press.
    int profileSwitchHoldTime = 5000;
    // Up to 4 output IDs (1-based, 0 = unused) to pulse when a profile becomes active.
    // Flattened [profile * 4 + slot], profile 0 = default profile.
    unsigned char profileNotifyOutputs[16] = {0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0};
    // Number of on/off pulses sent to the configured outputs for each profile.
    unsigned char profileNotifyPulseCount[4] = {3,3,3,3};
    // Currently active profile (0-3). Not persisted; always starts at 0 (default) on boot.
    unsigned char activeProfile = 0;

    // Keyboard keys of a profile, by input
    unsigned char* profileKeyboard(unsigned char profile) {
      switch (profile) {
        case 1: return buttonKeyboardProfile2;
        case 2: return buttonKeyboardProfile3;
        case 3: return buttonKeyboardProfile4;
        default: return buttonKeyboard;
      }
    }
    unsigned char buttonKeyDebounce[24] = {0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0};
    bool lastButtonState[32] = {0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0};
    // What each held input is sending right now, after shift, profile and button lock:
    // gamepad button (1-32, 0 = nothing) and keyboard key (0 = none). Set on the press
    // and kept until the release, so changing shift or profile in between can't leave
    // anything stuck. Bluetooth and XInput build their reports from these.
    unsigned char activeButton[32] = {0};
    unsigned char activeKey[32] = {0};
    unsigned char buttonDebounceCounter = 0;
    bool plungerMoving = false;
    long restingStateMax = 160;
    bool updateUSB = false;
    bool disableUSBSuspend = true;
    bool buttonPressed = false;
    // 0 is ignore accel option
    // 1 is quick release option
    // 2 ignore when not in use option
    // 3
    bool disableAccelOnPlungerMove = true;
    unsigned char  enablePlungerQuickRelease = true;
    bool disablePlungerWhenNotInUse = true;
    // 0 = gamepad only (legacy value, no longer user-selectable in the config tool),
    // 1 = keyboard only (falls back to gamepad if no keyboard mapping),
    // 2 = keyboard AND gamepad simultaneously. Global setting, applies across all
    // input profiles - profiles only change which keys are mapped.
    unsigned char disableButtonPressWhenKeyboardEnabled = 1;
    bool enablePlunger = true;
    // Also report how fast the plunger is moving, on the Rz axis (see Plunger::measureVelocity)
    bool plungerVelocityEnabled = false;
    bool bluetoothEnable = false;

    unsigned char tiltSuppress = 10;
    bool lightShowAttractEnabled = true;
    unsigned char lightShowTime = 10;
    bool reverseButtonOutputPolarity = true;

    // Velocity-based accelerometer input (see VP's "Accelerometer Velocity Input"
    // feature). When enabled, in addition to the usual raw acceleration on the
    // X/Y gamepad axes, the integrated velocity is reported on the Rx/Ry axes.
    bool accelerometerVelocityEnabled = false;
    int accelerometerVelocityDecayTime = 100;  // velocity half-life, in milliseconds
    // INT16 units per mm/s; full scale is 32767 / this value mm/s. For real-world
    // nudge strength, VPX 10.8.0 needs X/Y-Gain = 242842 / this value % (1518% at
    // 160), and VPX 10.8.1+ needs the sensor "Unit scale" = 32.768 / this value
    // (160 makes its built-in "Pinscape nudge velocity" preset, 0.2048, exact).
    int accelerometerVelocityScale = 160;

    // Soft limit on the acceleration reading. Below the knee the response is
    // linear; above it the reading is compressed toward accelerometerMax (and
    // never past it), so it takes increasingly hard hits to go further.
    bool accelerometerSoftLimitEnabled = false;
    unsigned char accelerometerSoftLimitKnee = 60;  // knee position, as a percent of the max

    // Legacy RS232/CDC serial DOF fallback for un-updated DirectOutput
    // installs (old DOF only knows the old serial protocol; admin/config
    // traffic is USB HID only regardless of this setting). Default on for
    // backward compatibility; disable once DOF is updated, to skip the
    // extra ComSerial polling in Communication::communicate() entirely.
    bool legacySerialDofEnabled = true;

    // Diagnostic-only hardware status, set by firmware at boot - not user
    // configurable and not persisted to preferences. The config tool reads
    // these (sent at the end of sendConfig()) to tell the user whether each
    // expansion board / the accelerometer was actually found, and on which
    // I2C address ("channel") it responded. 0 = not detected.
    unsigned char expansionBoard1State = 0;
    unsigned char expansionBoard2State = 0;
    unsigned char expansionBoard3State = 0;
    unsigned char mpuState = 0;

  private:
    // must match the size of toConfigBytes() in the config tool; the last byte is the end marker
    static const uint16_t CONFIG_TRANSFER_SIZE = 905;
    static const unsigned char CONFIG_END_MARKER = 42;
    unsigned char configTransfer[CONFIG_TRANSFER_SIZE];
    uint16_t configTransferPos = 0;
    void migrateInputs(const unsigned char (&legacyEvents)[INPUT_EVENT_COUNT]);
    void sanitizeInputs();
    unsigned char serialRead();
    unsigned char blockRead();
    void printError();
    void printComma(unsigned char value);
    void printIntComma(int value);
    void printSuccess();
    int16_t readIntFromByte();
    void readConfigArray(unsigned char* configArray, unsigned char size);
    void printConfigArray(unsigned char* configArray, unsigned char size);
    void readConfigString(char* str, uint8_t wireSize, uint8_t bufSize);
    void printConfigString(const char* str, uint8_t wireSize);

};

#endif
