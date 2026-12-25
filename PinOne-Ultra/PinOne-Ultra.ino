#include "UsbHid.h"
#include "XInput.h"
#include <Wire.h>
#include "Globals.h"
#include "OutputTask.h"
#include "Threading.h"

Plunger plunger;
Buttons buttons;
LightShow lightShow;
Accelerometer accel;
Communication comm;
Outputs outputs;
Config config;
BleController bleController;
WifiDof wifiDof;
LedStrips ledStrips;

// Arduino IDE board settings:
//   Board: ESP32-Arduino -> ESP32-S3-USB-OTG
//
// Three tasks run the firmware:
//  - loop() (input pass): plunger, accelerometer, buttons, USB/BLE reports.
//  - outputTaskFn() (OutputTask.cpp): DOF/config comms, light show, PWM and
//    expansion-board writes, IR. Input code hands it work via postOutputCommand().
//  - LedStrips: the COM port (addressable LEDs and old serial DOF) and the LED strips.
void setup() {
  threadingInit();

  // Before USB starts: the HID descriptor declares the nudge scale from these settings
  config.init();
  config.debug = false;

  // The USB mode has to be picked before USB starts: XInput when the config tool
  // selected it, unless a button is held at power-up. That is the way back to the
  // normal mode if XInput mode doesn't work with a host.
  bool xinput = Config::storedUsbXInputMode() && !buttons.anyButtonHeldAtBoot();

  // Register HID + CDC and start TinyUSB composite device
  usbHidSetup(xinput);  // registers HID descriptors, sets VID/PID, starts ComSerial CDC
  USB.begin();     // starts TinyUSB with composite HID + CDC
  usbHidStart();   // initialises HID report data structures

  // Wait up to 5s for the CDC port to be opened; board continues alone after timeout
  unsigned long _t = millis();
  while (!ComSerial && millis() - _t < 5000) delay(10);

  outputs.init();
  buttons.init();
  plunger.init();
  lightShow.init();

  if (config.accelerometer > 0) {
    accel.init();
  }

  if (config.bluetoothEnable) {
    bleController.begin();
  }

  // After Bluetooth, so it knows whether the radio is shared (see WifiDof::start())
  wifiDof.begin();

  ledStrips.begin();
  outputTaskStart();
}

void loop() {
  // One input pass per loop. Every input is read each time round instead of
  // on a 4-way rotation, so a button edge or plunger/accelerometer move is
  // reported on the next pass.
  ScopedLock inputPass(inputMutex);

  plunger.plungerRead();
  if (config.accelerometerEprom > 0) {
    accel.accelerometerRead();
  }

  // Check for button changes
  buttons.checkChanged();
  if (config.updateUSB || buttons.numberButtonsPressed > 0) {
    buttons.readInputs();
    Gamepad1.write();
    config.updateUSB = false;
    config.buttonPressed = false;
  }

  // nothing may stay pressed in the reports once every physical button is up
  buttons.reconcile();

  // retry a report that failed to send and refresh the current state regularly
  Gamepad1.service();
  BootKeyboard.service();
  SingleConsumer.service();

  // XInput mode: the controller report and rumble, from the same inputs
  if (usbXInputActive()) {
    XInputPad.update();
  }

  // Update BLE controller (reads directly from globals, no SPI needed)
  if (config.bluetoothEnable) {
    bleController.update();
  }
}
