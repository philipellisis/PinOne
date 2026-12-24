#include "Config.h"
#include <Arduino.h>
#include <Preferences.h>
#include "Globals.h"

static Preferences prefs;

// Convert a plunger value from the old 10-bit ADC counts (0-1023) to millivolts (0-3300)
static int countsToMv(int counts) {
  return (counts * 3300 + 511) / 1023;
}

// An axis index outside the valid range falls back to its default
static unsigned char validAxis(unsigned char axis, unsigned char count, unsigned char fallback) {
  return axis < count ? axis : fallback;
}

// An output number (1-63, 0 = none) outside the valid range falls back to its default
static unsigned char validOutput(unsigned char output, unsigned char fallback) {
  return output <= 63 ? output : fallback;
}

static unsigned char validRumbleThreshold(unsigned char threshold) {
  return constrain(threshold, 1, 100);
}

static uint16_t validArtnetUniverse(int universe) {
  return (uint16_t)universe & 0x7FFF;
}

static uint16_t validArtnetChannel(int channel) {
  return (channel >= 1 && channel <= 512) ? channel : 1;
}

// Reads a string pref into a zero-filled buffer, so the unused tail is always
// zeros when the buffer is sent to the config tool
static void loadStringPref(const char* key, char* buf, size_t bufSize) {
  memset(buf, 0, bufSize);
  String value = prefs.getString(key, "");
  strncpy(buf, value.c_str(), bufSize - 1);
}

Config::Config() {
}

bool Config::storedUsbXInputMode() {
  Preferences p;
  if (!p.begin("pinone", true)) return false;  // nothing saved yet
  bool on = p.getBool("configured", false) && p.getBool("usbXInput", false);
  p.end();
  return on;
}

void Config::init() {
  prefs.begin("pinone", true); // read-only

  bool configured = prefs.getBool("configured", false);

  if (configured) {
    prefs.getBytes("toyOpt", toySpecialOption, 63);
    prefs.getBytes("offState", turnOffState, 63);
    prefs.getBytes("maxOut", maxOutputState, 63);
    prefs.getBytes("maxTime", maxOutputTime, 63);

    plungerMax = prefs.getInt("plgMax", plungerMax);
    plungerMin = prefs.getInt("plgMin", plungerMin);
    plungerMid = prefs.getInt("plgMid", plungerMid);

    prefs.getBytes("solBtnMap", solenoidButtonMap, 4);
    prefs.getBytes("solOutMap", solenoidOutputMap, 4);

    orientation = prefs.getUChar("orient", orientation);
    // Boards saved before rotation calibration only have the 90 degree
    // orientation in the low two bits; 18 steps of 5 degrees = 90 degrees.
    orientationRotation = prefs.getUChar("orientRot", (orientation & 3) * 18) % 72;
    axisRotationOffset = prefs.getUChar("axisRotOff", 0) % 72;
    accelerometer = prefs.getUChar("accel", accelerometer);
    accelerometerEprom = accelerometer;

    accelerometerSensitivity = prefs.getUChar("accelSens", accelerometerSensitivity);
    accelerometerDeadZone = prefs.getInt("accelDZ", accelerometerDeadZone);

    accelerometerTilt = prefs.getInt("accelTilt", accelerometerTilt);
    accelerometerMax = prefs.getInt("accelMax", accelerometerMax);

    plungerAverageRead = prefs.getUChar("plgAvgRead", plungerAverageRead);
    nightModeButton = prefs.getUChar("nightBtn", nightModeButton);
    shiftButton = prefs.getUChar("shiftBtn", shiftButton);

    disableAccelOnPlungerMove = prefs.getBool("disAccelPlg", disableAccelOnPlungerMove);
    enablePlungerQuickRelease = prefs.getUChar("plgQR", enablePlungerQuickRelease);
    disablePlungerWhenNotInUse = prefs.getBool("disPlgIdle", disablePlungerWhenNotInUse);
    disableButtonPressWhenKeyboardEnabled = prefs.getUChar("kbdMode", disableButtonPressWhenKeyboardEnabled);

    accelerometerTiltY = prefs.getInt("accelTiltY", accelerometerTiltY);
    accelerometerMaxY = prefs.getInt("accelMaxY", accelerometerMaxY);

    prefs.getBytes("btnKbd", buttonKeyboard, 32);

    prefs.getBytes("btnDebounce", buttonKeyDebounce, 24);
    buttonDebounceCounter = prefs.getUChar("dbncCount", buttonDebounceCounter);
    enablePlunger = prefs.getBool("enPlunger", enablePlunger);

    tiltSuppress = prefs.getUChar("tiltSupp", tiltSuppress);
    lightShowAttractEnabled = prefs.getBool("lsAttract", lightShowAttractEnabled);

    lightShowTime = prefs.getUChar("lsTime", lightShowTime);
    reverseButtonOutputPolarity = prefs.getBool("revBtnPol", reverseButtonOutputPolarity);
    disableUSBSuspend = prefs.getBool("disUSBSusp", disableUSBSuspend);
    bluetoothEnable = prefs.getBool("bleEnable", bluetoothEnable);
    debug = prefs.getBool("debug", debug);
    prefs.getBytes("btnRemap", buttonRemap, 32);
    irOutputPin = prefs.getUChar("irOutPin", irOutputPin);
    irProtocol = prefs.getUChar("irProto", irProtocol);
    irCode = prefs.getULong("irCode", irCode);
    irBits = prefs.getUChar("irBits", irBits);
    irButton = prefs.getUChar("irButton", irButton);
    lowLatencyMode = prefs.getBool("lowLatency", lowLatencyMode);
    plungerRestingDeadZone = prefs.getUChar("plgRestDZ", plungerRestingDeadZone);

    // Boards saved before the plunger moved to millivolts stored calibration in
    // 10-bit ADC counts (0-1023). Convert those once here; the next save writes
    // the "plgUnits" marker so the conversion never runs twice.
    if (!prefs.isKey("plgUnits") && prefs.isKey("plgMax")) {
      plungerMax = countsToMv(plungerMax);
      plungerMin = countsToMv(plungerMin);
      plungerMid = countsToMv(plungerMid);
      plungerRestingDeadZone = (unsigned char)min(countsToMv(plungerRestingDeadZone), 255);
    }

    accelerometerVelocityEnabled = prefs.getBool("accelVelEn", accelerometerVelocityEnabled);
    accelerometerVelocityDecayTime = prefs.getInt("accelVelDecay", accelerometerVelocityDecayTime);
    accelerometerVelocityScale = prefs.getInt("accelVelScale", accelerometerVelocityScale);
    accelerometerSoftLimitEnabled = prefs.getBool("accelSoftEn", accelerometerSoftLimitEnabled);
    accelerometerSoftLimitKnee = prefs.getUChar("accelSoftKnee", accelerometerSoftLimitKnee);
    bleXboxMode = prefs.getBool("bleXbox", bleXboxMode);
    bleRumbleLeftOutput = validOutput(prefs.getUChar("rumbleOutL", bleRumbleLeftOutput), 1);
    bleRumbleRightOutput = validOutput(prefs.getUChar("rumbleOutR", bleRumbleRightOutput), 2);
    bleRumblePwm = prefs.getBool("rumblePwm", bleRumblePwm);
    bleRumbleThreshold = validRumbleThreshold(prefs.getUChar("rumbleThresh", bleRumbleThreshold));
    usbXInputMode = prefs.getBool("usbXInput", usbXInputMode);
    plungerVelocityEnabled = prefs.getBool("plgVelEn", plungerVelocityEnabled);

    wifiEnabled = prefs.getBool("wifiEn", wifiEnabled);
    loadStringPref("wifiSsid", wifiSsid, sizeof(wifiSsid));
    loadStringPref("wifiPass", wifiPassword, sizeof(wifiPassword));
    artnetUniverse = validArtnetUniverse(prefs.getUShort("artUni", artnetUniverse));
    artnetFirstChannel = validArtnetChannel(prefs.getUShort("artCh", artnetFirstChannel));

    usbNudgeXAxis = validAxis(prefs.getUChar("usbAxNudX", usbNudgeXAxis), USB_AXIS_COUNT, 0);
    usbNudgeYAxis = validAxis(prefs.getUChar("usbAxNudY", usbNudgeYAxis), USB_AXIS_COUNT, 1);
    usbPlungerAxis = validAxis(prefs.getUChar("usbAxPlg", usbPlungerAxis), USB_AXIS_COUNT, 2);
    usbVelocityXAxis = validAxis(prefs.getUChar("usbAxVelX", usbVelocityXAxis), USB_AXIS_COUNT, 3);
    usbVelocityYAxis = validAxis(prefs.getUChar("usbAxVelY", usbVelocityYAxis), USB_AXIS_COUNT, 4);
    bleNudgeXAxis = validAxis(prefs.getUChar("bleAxNudX", bleNudgeXAxis), BLE_AXIS_COUNT, 0);
    bleNudgeYAxis = validAxis(prefs.getUChar("bleAxNudY", bleNudgeYAxis), BLE_AXIS_COUNT, 1);
    blePlungerAxis = validAxis(prefs.getUChar("bleAxPlg", blePlungerAxis), BLE_AXIS_COUNT, 3);

    legacySerialDofEnabled = prefs.getBool("legacyDofSer", legacySerialDofEnabled);

    prefs.getBytes("kbdProf2", buttonKeyboardProfile2, 32);
    prefs.getBytes("kbdProf3", buttonKeyboardProfile3, 32);
    prefs.getBytes("kbdProf4", buttonKeyboardProfile4, 32);
    profileCount = prefs.getUChar("profCount", profileCount);
    profileSwitchButton = prefs.getUChar("profSwBtn", profileSwitchButton);
    profileSwitchHoldTime = prefs.getInt("profHoldMs", profileSwitchHoldTime);
    prefs.getBytes("profNotifyOut", profileNotifyOutputs, 16);
    prefs.getBytes("profNotifyCnt", profileNotifyPulseCount, 4);

    if (prefs.isKey("shiftMap")) {
      prefs.getBytes("shiftMap", shiftRemap, sizeof(shiftRemap));
      prefs.getBytes("shiftKeys", shiftKeyboard, sizeof(shiftKeyboard));
      prefs.getBytes("eventBtns", eventButtons, sizeof(eventButtons));
    } else {
      // Saved by firmware from before the per-input shift and event settings
      const unsigned char push = prefs.getUChar("plgBtnPush", 0);  // 1 = max, 2 = min, 3 = both
      const unsigned char launch = prefs.getUChar("plgLaunch", 23);
      const bool tilt = prefs.getUChar("tiltBtn", 24) == 23;
      const unsigned char events[INPUT_EVENT_COUNT] = {
        launch,
        (push == 1 || push == 3) ? launch : (unsigned char)255,
        push >= 2 ? launch : (unsigned char)255,
        tilt ? prefs.getUChar("tiltBtnUp", 9) : (unsigned char)255,
        tilt ? prefs.getUChar("tiltBtnDn", 10) : (unsigned char)255,
        tilt ? prefs.getUChar("tiltBtnL", 11) : (unsigned char)255,
        tilt ? prefs.getUChar("tiltBtnR", 12) : (unsigned char)255
      };
      migrateInputs(events);
    }
    sanitizeInputs();

    buttonLockButton = prefs.getUChar("lockBtn", buttonLockButton);
    buttonLockAllowedMask = prefs.getULong("lockMask", buttonLockAllowedMask);

    if (prefs.isKey("bleMap")) {
      prefs.getBytes("bleMap", bleButtonMap, 32);
      bleMapStored = true;
    }
    if (prefs.isKey("devName")) {
      String name = prefs.getString("devName", "PinOne");
      strncpy(deviceName, name.c_str(), sizeof(deviceName) - 1);
      deviceName[sizeof(deviceName) - 1] = '\0';
    }

  } else {
    prefs.end();
    //save default config in case it's never been done before
    saveConfig();
    return;
  }

  prefs.end();
}

// Converts input settings saved by older firmware, keeping what every button does:
//  - a keyboard key used to belong to the gamepad button an input was mapped to; now
//    it belongs to the input itself
//  - shift used to turn inputs 5-12 into inputs 25-32, with their mapping and key
//  - the plunger and tilt buttons were the same in every profile
// The config tool does the same for older backups (BoardConfiguration.migrateInputs).
void Config::migrateInputs(const unsigned char (&legacyEvents)[INPUT_EVENT_COUNT]) {
  sanitizeInputs();  // buttonRemap is used as an index below
  for (uint8_t p = 0; p < PROFILE_COUNT; p++) {
    unsigned char* keys = profileKeyboard(p);
    unsigned char oldKeys[32];
    memcpy(oldKeys, keys, sizeof(oldKeys));
    for (uint8_t i = 0; i < 32; i++) {
      keys[i] = oldKeys[buttonRemap[i] - 1];
    }
    memset(shiftKeyboard[p], 0, sizeof(shiftKeyboard[p]));
    for (uint8_t i = 4; i < 12; i++) {
      shiftKeyboard[p][i] = keys[i + 20];
    }
    memcpy(eventButtons[p], legacyEvents, sizeof(eventButtons[p]));
  }
  memset(shiftRemap, 0, sizeof(shiftRemap));
  for (uint8_t i = 4; i < 12; i++) {
    shiftRemap[i] = buttonRemap[i + 20];
  }
}

// Button numbers and profiles are used as array indexes, so never keep a bad one
void Config::sanitizeInputs() {
  for (uint8_t i = 0; i < 32; i++) {
    if (buttonRemap[i] < 1 || buttonRemap[i] > 32) buttonRemap[i] = i + 1;
    if (shiftRemap[i] > 32) shiftRemap[i] = 0;
  }
  if (profileCount > PROFILE_COUNT - 1) profileCount = PROFILE_COUNT - 1;
  if (activeProfile > profileCount) activeProfile = 0;
}

void Config::saveConfig() {
    prefs.begin("pinone", false); // read-write

    prefs.putBytes("toyOpt", toySpecialOption, 63);
    prefs.putBytes("offState", turnOffState, 63);
    prefs.putBytes("maxOut", maxOutputState, 63);
    prefs.putBytes("maxTime", maxOutputTime, 63);

    prefs.putInt("plgMax", plungerMax);
    prefs.putInt("plgMin", plungerMin);
    prefs.putInt("plgMid", plungerMid);
    prefs.putUChar("plgUnits", 1);  // 1 = plunger calibration in millivolts

    prefs.putBytes("solBtnMap", solenoidButtonMap, 4);
    prefs.putBytes("solOutMap", solenoidOutputMap, 4);

    prefs.putUChar("orient", orientation);
    prefs.putUChar("orientRot", orientationRotation);
    prefs.putUChar("axisRotOff", axisRotationOffset);
    prefs.putUChar("accel", accelerometer);

    prefs.putUChar("accelSens", accelerometerSensitivity);
    prefs.putInt("accelDZ", accelerometerDeadZone);

    prefs.putInt("accelTilt", accelerometerTilt);
    prefs.putInt("accelMax", accelerometerMax);

    prefs.putUChar("plgAvgRead", plungerAverageRead);
    prefs.putUChar("nightBtn", nightModeButton);
    prefs.putUChar("shiftBtn", shiftButton);

    prefs.putBool("disAccelPlg", disableAccelOnPlungerMove);
    prefs.putUChar("plgQR", enablePlungerQuickRelease);
    prefs.putBool("disPlgIdle", disablePlungerWhenNotInUse);
    prefs.putUChar("kbdMode", disableButtonPressWhenKeyboardEnabled);

    prefs.putInt("accelTiltY", accelerometerTiltY);
    prefs.putInt("accelMaxY", accelerometerMaxY);

    prefs.putBytes("btnKbd", buttonKeyboard, 32);

    prefs.putBytes("btnDebounce", buttonKeyDebounce, 24);

    prefs.putUChar("dbncCount", buttonDebounceCounter);
    prefs.putBool("enPlunger", enablePlunger);
    prefs.putBool("plgVelEn", plungerVelocityEnabled);

    prefs.putUChar("tiltSupp", tiltSuppress);
    prefs.putBool("lsAttract", lightShowAttractEnabled);

    prefs.putUChar("lsTime", lightShowTime);
    prefs.putBool("revBtnPol", reverseButtonOutputPolarity);
    prefs.putBool("disUSBSusp", disableUSBSuspend);
    prefs.putBool("bleEnable", bluetoothEnable);
    prefs.putBool("debug", debug);
    prefs.putBytes("btnRemap", buttonRemap, 32);
    prefs.putBytes("shiftMap", shiftRemap, sizeof(shiftRemap));
    prefs.putBytes("shiftKeys", shiftKeyboard, sizeof(shiftKeyboard));
    prefs.putBytes("eventBtns", eventButtons, sizeof(eventButtons));

    prefs.putUChar("irOutPin", irOutputPin);
    prefs.putUChar("irProto", irProtocol);
    prefs.putULong("irCode", irCode);
    prefs.putUChar("irBits", irBits);
    prefs.putUChar("irButton", irButton);
    prefs.putBool("lowLatency", lowLatencyMode);
    prefs.putUChar("plgRestDZ", plungerRestingDeadZone);

    prefs.putBool("accelVelEn", accelerometerVelocityEnabled);
    prefs.putInt("accelVelDecay", accelerometerVelocityDecayTime);
    prefs.putInt("accelVelScale", accelerometerVelocityScale);
    prefs.putBool("accelSoftEn", accelerometerSoftLimitEnabled);
    prefs.putUChar("accelSoftKnee", accelerometerSoftLimitKnee);
    prefs.putBool("bleXbox", bleXboxMode);
    prefs.putUChar("rumbleOutL", bleRumbleLeftOutput);
    prefs.putUChar("rumbleOutR", bleRumbleRightOutput);
    prefs.putBool("rumblePwm", bleRumblePwm);
    prefs.putUChar("rumbleThresh", bleRumbleThreshold);
    prefs.putBool("usbXInput", usbXInputMode);

    prefs.putBool("wifiEn", wifiEnabled);
    prefs.putString("wifiSsid", wifiSsid);
    prefs.putString("wifiPass", wifiPassword);
    prefs.putUShort("artUni", artnetUniverse);
    prefs.putUShort("artCh", artnetFirstChannel);

    prefs.putUChar("usbAxNudX", usbNudgeXAxis);
    prefs.putUChar("usbAxNudY", usbNudgeYAxis);
    prefs.putUChar("usbAxPlg", usbPlungerAxis);
    prefs.putUChar("usbAxVelX", usbVelocityXAxis);
    prefs.putUChar("usbAxVelY", usbVelocityYAxis);
    prefs.putUChar("bleAxNudX", bleNudgeXAxis);
    prefs.putUChar("bleAxNudY", bleNudgeYAxis);
    prefs.putUChar("bleAxPlg", blePlungerAxis);

    prefs.putBool("legacyDofSer", legacySerialDofEnabled);

    prefs.putBytes("kbdProf2", buttonKeyboardProfile2, 32);
    prefs.putBytes("kbdProf3", buttonKeyboardProfile3, 32);
    prefs.putBytes("kbdProf4", buttonKeyboardProfile4, 32);
    prefs.putUChar("profCount", profileCount);
    prefs.putUChar("profSwBtn", profileSwitchButton);
    prefs.putInt("profHoldMs", profileSwitchHoldTime);
    prefs.putBytes("profNotifyOut", profileNotifyOutputs, 16);
    prefs.putBytes("profNotifyCnt", profileNotifyPulseCount, 4);

    prefs.putUChar("lockBtn", buttonLockButton);
    prefs.putULong("lockMask", buttonLockAllowedMask);

    prefs.putBytes("bleMap", bleButtonMap, 32);
    prefs.putString("devName", deviceName);

    prefs.putBool("configured", true);
    prefs.end();
}

bool Config::receiveConfig() {
    done = 0;
    for (uint16_t i = 0; i < CONFIG_TRANSFER_SIZE; i++) {
      configTransfer[i] = serialRead();
    }
    if (done == 0 && configTransfer[CONFIG_TRANSFER_SIZE - 1] == CONFIG_END_MARKER) {
      return true;
    }
    // Drop what is left of a garbled transfer, so the DOF parser doesn't read the
    // rest of the config as output or admin commands
    while (HidConfig.available()) {
      HidConfig.read();
    }
    printError();
    return false;
}

// Applies the transfer receiveConfig() has checked; blockRead() reads from that buffer.
void Config::updateConfigFromSerial() {
    configTransferPos = 0;
    // get first 62 bank maximum values
    readConfigArray(toySpecialOption, 63);
    // get next 62 bank maximum values
    readConfigArray(turnOffState, 63);
    // get next 62 bank maximum values
    readConfigArray(maxOutputState, 63);
    // get next 62 bank maximum values
    readConfigArray(maxOutputTime, 63);

    plungerMax = readIntFromByte();
    plungerMin = readIntFromByte();
    plungerMid = readIntFromByte();
    readConfigArray(solenoidButtonMap, 4);
    readConfigArray(solenoidOutputMap, 4);

    orientation = blockRead();
    accelerometer = blockRead();
    accelerometerSensitivity = blockRead();
    accelerometerDeadZone = readIntFromByte();
    blockRead(); // reserved (was the plunger min/max option)
    accelerometerTilt = readIntFromByte();
    accelerometerMax = readIntFromByte();
    plungerAverageRead = blockRead();
    nightModeButton = blockRead();
    blockRead(); // reserved (was the plunger launch button)
    blockRead(); // reserved (was the tilt buttons enable)
    shiftButton = blockRead();

    readConfigArray(buttonKeyboard, 32);

    disableAccelOnPlungerMove = blockRead();
    enablePlungerQuickRelease = blockRead();
    disablePlungerWhenNotInUse = blockRead();
    disableButtonPressWhenKeyboardEnabled = blockRead();
    accelerometerTiltY = readIntFromByte();
    accelerometerMaxY = readIntFromByte();


    readConfigArray(buttonKeyDebounce, 24);
    buttonDebounceCounter = blockRead();
    enablePlunger = blockRead();

    tiltSuppress = blockRead();
    lightShowAttractEnabled = blockRead();
    lightShowTime = blockRead();
    reverseButtonOutputPolarity = blockRead();
    disableUSBSuspend = blockRead();
    bluetoothEnable = blockRead();
    debug = blockRead();
    readConfigArray(buttonRemap, 32);
    configTransferPos += 4; // reserved (were the tilt buttons)

    irOutputPin = blockRead();
    irProtocol = blockRead();
    irCode = (uint32_t)blockRead() << 24;
    irCode |= (uint32_t)blockRead() << 16;
    irCode |= (uint32_t)blockRead() << 8;
    irCode |= blockRead();
    irBits = blockRead();
    irButton = blockRead();
    lowLatencyMode = blockRead();
    plungerRestingDeadZone = blockRead();

    accelerometerVelocityEnabled = blockRead();
    accelerometerVelocityDecayTime = readIntFromByte();
    accelerometerVelocityScale = readIntFromByte();

    legacySerialDofEnabled = blockRead();

    readConfigArray(buttonKeyboardProfile2, 32);
    readConfigArray(buttonKeyboardProfile3, 32);
    readConfigArray(buttonKeyboardProfile4, 32);
    profileCount = blockRead();
    profileSwitchButton = blockRead();
    profileSwitchHoldTime = readIntFromByte();
    readConfigArray(profileNotifyOutputs, 16);
    readConfigArray(profileNotifyPulseCount, 4);

    orientationRotation = blockRead() % 72;
    axisRotationOffset = blockRead() % 72;

    buttonLockButton = blockRead();
    buttonLockAllowedMask = (uint32_t)blockRead() << 24;
    buttonLockAllowedMask |= (uint32_t)blockRead() << 16;
    buttonLockAllowedMask |= (uint32_t)blockRead() << 8;
    buttonLockAllowedMask |= blockRead();
    // Don't leave the board locked if the lock button was just disabled or changed
    buttonLockActive = false;

    readConfigArray(bleButtonMap, 32);
    for (uint8_t i = 0; i < 32; i++) {
      deviceName[i] = (char)blockRead();
    }
    deviceName[31] = '\0';
    if (deviceName[0] == '\0') strcpy(deviceName, "PinOne");
    bleMapStored = true;

    accelerometerSoftLimitEnabled = blockRead();
    unsigned char softKnee = blockRead();  // read once; constrain() is a macro
    accelerometerSoftLimitKnee = constrain(softKnee, 1, 99);
    bleXboxMode = blockRead();

    usbNudgeXAxis = validAxis(blockRead(), USB_AXIS_COUNT, 0);
    usbNudgeYAxis = validAxis(blockRead(), USB_AXIS_COUNT, 1);
    usbPlungerAxis = validAxis(blockRead(), USB_AXIS_COUNT, 2);
    usbVelocityXAxis = validAxis(blockRead(), USB_AXIS_COUNT, 3);
    usbVelocityYAxis = validAxis(blockRead(), USB_AXIS_COUNT, 4);
    bleNudgeXAxis = validAxis(blockRead(), BLE_AXIS_COUNT, 0);
    bleNudgeYAxis = validAxis(blockRead(), BLE_AXIS_COUNT, 1);
    blePlungerAxis = validAxis(blockRead(), BLE_AXIS_COUNT, 3);

    bleRumbleLeftOutput = validOutput(blockRead(), 1);
    bleRumbleRightOutput = validOutput(blockRead(), 2);
    bleRumblePwm = blockRead();
    bleRumbleThreshold = validRumbleThreshold(blockRead());

    wifiEnabled = blockRead();
    readConfigString(wifiSsid, 32, sizeof(wifiSsid));
    // The tool never gets the password back, so it only sends one when the user
    // has typed a new one (1); otherwise (0) the saved password is kept
    bool setPassword = blockRead() == 1;
    if (setPassword) {
      readConfigString(wifiPassword, 64, sizeof(wifiPassword));
    } else {
      configTransferPos += 64;
    }
    artnetUniverse = validArtnetUniverse((uint16_t)readIntFromByte());
    artnetFirstChannel = validArtnetChannel((uint16_t)readIntFromByte());

    usbXInputMode = blockRead();
    plungerVelocityEnabled = blockRead();

    readConfigArray(shiftRemap, 32);
    for (uint8_t p = 0; p < PROFILE_COUNT; p++) {
      readConfigArray(shiftKeyboard[p], 32);
    }
    for (uint8_t p = 0; p < PROFILE_COUNT; p++) {
      readConfigArray(eventButtons[p], INPUT_EVENT_COUNT);
    }
    sanitizeInputs();

    blockRead(); // end marker, already checked by receiveConfig()

    saveConfig();
    printSuccess();
}


void Config::printError() {
  ConfigOut.print(F("R,E\r\n"));
  ConfigOut.flush();
}

void Config::sendConfig() {
    ConfigOut.print(F("C,"));

    printConfigArray(toySpecialOption, 63);
    printConfigArray(turnOffState, 63);
    printConfigArray(maxOutputState, 63);
    printConfigArray(maxOutputTime, 63);

    printIntComma(plungerMax);
    printIntComma(plungerMin);
    printIntComma(plungerMid);

    printConfigArray(solenoidButtonMap, 4);
    printConfigArray(solenoidOutputMap, 4);

    printComma(orientation);
    printComma(accelerometer);
    printComma(accelerometerSensitivity);
    printIntComma(accelerometerDeadZone);
    printComma(0); // reserved (was the plunger min/max option)
    printIntComma(accelerometerTilt);
    printIntComma(accelerometerMax);
    printComma(plungerAverageRead);
    printComma(nightModeButton);
    printComma(0); // reserved (was the plunger launch button)
    printComma(0); // reserved (was the tilt buttons enable)
    printComma(shiftButton);
    printConfigArray(buttonKeyboard, 32);

    printComma(disableAccelOnPlungerMove);
    printComma(enablePlungerQuickRelease);
    printComma(disablePlungerWhenNotInUse);
    printComma(disableButtonPressWhenKeyboardEnabled);
    printIntComma(accelerometerTiltY);
    printIntComma(accelerometerMaxY);

    printConfigArray(buttonKeyDebounce, 24);
    printComma(buttonDebounceCounter);
    printComma(enablePlunger);

    printComma(tiltSuppress);
    printComma(lightShowAttractEnabled);
    printComma(lightShowTime);
    printComma(reverseButtonOutputPolarity);
    printComma(disableUSBSuspend);
    printComma(bluetoothEnable);
    printComma(debug);
    printConfigArray(buttonRemap, 32);
    for (uint8_t i = 0; i < 4; i++) {
      printComma(0); // reserved (were the tilt buttons)
    }

    printComma(irOutputPin);
    printComma(irProtocol);
    printComma((unsigned char)(irCode >> 24));
    printComma((unsigned char)(irCode >> 16));
    printComma((unsigned char)(irCode >> 8));
    printComma((unsigned char)(irCode & 0xFF));
    printComma(irBits);
    printComma(irButton);
    printComma(lowLatencyMode);
    printComma(plungerRestingDeadZone);

    printComma(accelerometerVelocityEnabled);
    printIntComma(accelerometerVelocityDecayTime);
    printIntComma(accelerometerVelocityScale);

    printComma(legacySerialDofEnabled);

    printConfigArray(buttonKeyboardProfile2, 32);
    printConfigArray(buttonKeyboardProfile3, 32);
    printConfigArray(buttonKeyboardProfile4, 32);
    printComma(profileCount);
    printComma(profileSwitchButton);
    printIntComma(profileSwitchHoldTime);
    printConfigArray(profileNotifyOutputs, 16);
    printConfigArray(profileNotifyPulseCount, 4);

    printComma(orientationRotation);
    printComma(axisRotationOffset);

    printComma(buttonLockButton);
    printComma((unsigned char)(buttonLockAllowedMask >> 24));
    printComma((unsigned char)(buttonLockAllowedMask >> 16));
    printComma((unsigned char)(buttonLockAllowedMask >> 8));
    printComma((unsigned char)(buttonLockAllowedMask & 0xFF));

    printConfigArray(bleButtonMap, 32);
    for (uint8_t i = 0; i < 32; i++) {
      printComma((unsigned char)deviceName[i]);
    }

    printComma(expansionBoard1State);
    printComma(expansionBoard2State);
    printComma(expansionBoard3State);
    printComma(mpuState);

    printComma(accelerometerSoftLimitEnabled);
    printComma(accelerometerSoftLimitKnee);
    printComma(bleXboxMode);

    printComma(usbNudgeXAxis);
    printComma(usbNudgeYAxis);
    printComma(usbPlungerAxis);
    printComma(usbVelocityXAxis);
    printComma(usbVelocityYAxis);
    printComma(bleNudgeXAxis);
    printComma(bleNudgeYAxis);
    printComma(blePlungerAxis);

    printComma(bleRumbleLeftOutput);
    printComma(bleRumbleRightOutput);
    printComma(bleRumblePwm);
    printComma(bleRumbleThreshold);

    printComma(wifiEnabled);
    printConfigString(wifiSsid, 32);
    printComma(wifiPassword[0] != '\0');  // only whether one is saved, never the password
    printIntComma(artnetUniverse);
    printIntComma(artnetFirstChannel);

    printComma(usbXInputMode);
    printComma(plungerVelocityEnabled);

    printConfigArray(shiftRemap, 32);
    for (uint8_t p = 0; p < PROFILE_COUNT; p++) {
      printConfigArray(shiftKeyboard[p], 32);
    }
    for (uint8_t p = 0; p < PROFILE_COUNT; p++) {
      printConfigArray(eventButtons[p], INPUT_EVENT_COUNT);
    }

    ConfigOut.print(F("E\r\n"));
    ConfigOut.flush();
}

void Config::printComma(unsigned char value) {
  ConfigOut.print(value);
  ConfigOut.print(F(","));
}

void Config::printIntComma(int value) {
  ConfigOut.print(value);
  ConfigOut.print(F(","));
}

void Config::printSuccess() {
  ConfigOut.print(F("R,S\r\n"));
  ConfigOut.flush();
}

unsigned char Config::blockRead() {
    if (configTransferPos >= CONFIG_TRANSFER_SIZE) {
      return 0;
    }
    return configTransfer[configTransferPos++];
}

// Next byte of the transfer from the tool, waiting up to 5s for it
unsigned char Config::serialRead() {
    if (done > 0) {
      return 0;
    }
    uint32_t t1 = millis();
    uint32_t t2 = millis();
    while ((t2 - t1) < 5000) {
      if (HidConfig.available() > 0) {
        return HidConfig.read();
      }
      t2 = millis();
      delay(50);
    }
    done = 1;
    return 0;
}

int16_t Config::readIntFromByte() {
  // two statements: the order the operands of + are evaluated in is not defined
  int16_t high = blockRead();
  return (high << 8) + blockRead();
}

void Config::readConfigArray(unsigned char* configArray, unsigned char size) {
  for (uint8_t i = 0; i < size; i++) {
    configArray[i] = blockRead();
  }
}

void Config::printConfigArray(unsigned char* configArray, unsigned char size) {
  for (uint8_t i = 0; i < size; i++) {
    printComma(configArray[i]);
  }
}

// A string field on the wire is wireSize bytes, zero-padded. The buffer is one
// byte longer than the longest string so a full-length one is still terminated.
void Config::readConfigString(char* str, uint8_t wireSize, uint8_t bufSize) {
  memset(str, 0, bufSize);
  for (uint8_t i = 0; i < wireSize; i++) {
    char c = (char)blockRead();
    if (i < bufSize - 1) str[i] = c;
  }
}

void Config::printConfigString(const char* str, uint8_t wireSize) {
  bool ended = false;
  for (uint8_t i = 0; i < wireSize; i++) {
    if (str[i] == '\0') ended = true;
    printComma(ended ? 0 : (unsigned char)str[i]);
  }
}
