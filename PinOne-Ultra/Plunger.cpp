#include "Plunger.h"
#include <Arduino.h>
#include "UsbHid.h"
#include "Globals.h"
#include "Pins.h"
#include "GamepadDescriptor.h"

// Plunger output uses the same full signed 16-bit range as the accelerometer axes
static const float PLUNGER_AXIS_SCALE = 32768.0f;
static const float PLUNGER_AXIS_MAX   = 32767.0f;

// Samples closer together than this make the time step too uncertain
static const uint32_t VELOCITY_MIN_SAMPLE_US = 1000;
// How long the launch velocity is held after a release: a few USB reports, so the PC
// can't miss it
static const uint32_t VELOCITY_HOLD_US = 40000;
// A forward stroke only counts as a release from at least this far back
static const float VELOCITY_RELEASE_MIN_PULL = PLUNGER_AXIS_MAX / 6;
// Smaller velocities are reported as 0, so sensor noise doesn't keep the axis moving
static const float VELOCITY_NOISE_FLOOR = 300.0f;


Plunger::Plunger() {
  pinMode(PIN_PLUNGER, INPUT); // plunger (analog ADC input)

  restingStartTime = millis(); // Initialize the timestamp
}

void Plunger::init() {
  analogSetAttenuation(ADC_11db);
  analogReadResolution(12);
  resetPlunger();
  priorTime = millis();
}

void Plunger::resetPlunger() {
  plungerScaleFactor = (float)(config.plungerMid - config.plungerMin) / (float)(config.plungerMax - config.plungerMid);
  restingStartTime = millis(); // Reset the resting start time
  resetVelocity();
}

void Plunger::plungerRead() {
  if (config.enablePlunger == false) {
    updateGamepadAxis(0);
    updateVelocityAxis(0);
    return;
  }

  // Readings are in millivolts (0-3300). Averaging is done in floating point so
  // the sub-mV fraction survives and the mapping can use it.
  uint32_t readStart = micros();
  float sensorValue = (int16_t)analogReadMilliVolts(PIN_PLUNGER);

  if (config.plungerMoving == true || config.disablePlungerWhenNotInUse == 0) {
    for (uint8_t i = 0; i < config.plungerAverageRead; i++) {
      sensorValue += (int16_t)analogReadMilliVolts(PIN_PLUNGER);
    }
    sensorValue = sensorValue / (config.plungerAverageRead + 1);
  }
  // An average stands for the middle of the time it was taken over
  uint32_t sampleTime = readStart + (micros() - readStart) / 2;
  truePriorValue = sensorValue;

  // this checks that the plunger is sitting stationary. If so, it will enable the accelerometer. It also checks if there is nothing connected. to ensure the accelerometer still works even if the plunger is disconnected
  uint32_t currentTime = millis();

  if ((sensorValue < config.plungerMid + config.plungerRestingDeadZone && sensorValue > config.plungerMid - config.plungerRestingDeadZone) || sensorValue < 32) {
    if (currentTime - restingStartTime >= config.restingStateMax) {
      // Plunger is in the resting state when the timer exceeds restingStateMax
      config.plungerMoving = false;
    }
  } else {
    // Reset the timer if the plunger is moving
    restingStartTime = currentTime;
    config.plungerMoving = true;
  }

  // Handle plunger button push logic for max position
  if (config.plungerButtonPush == 1 || config.plungerButtonPush == 3) {
    updateButtonState(buttonState, sensorValue >= config.plungerMax - 64, true);
    updateButtonState(buttonState, sensorValue < config.plungerMax - 64, false);
  }

  // Handle plunger button push logic for min position
  if (config.plungerButtonPush >= 2) {
    updateButtonState(buttonState2, sensorValue <= config.plungerMin + 32, true);
    updateButtonState(buttonState2, sensorValue > config.plungerMin + 32, false);
  }

  // Map the calibrated reading to -32767..32767. Readings beyond the calibrated
  // min/max clamp to full scale.
  float fraction;
  if (sensorValue <= config.plungerMid) {
    fraction = -(1 - (float)(sensorValue - config.plungerMin) / (config.plungerMid - config.plungerMin));
  } else {
    fraction = (float)(sensorValue - config.plungerMid) / (config.plungerMax - config.plungerMid);
  }
  float scaled = fraction * PLUNGER_AXIS_SCALE;
  if (scaled > PLUNGER_AXIS_MAX) scaled = PLUNGER_AXIS_MAX;
  if (scaled < -PLUNGER_AXIS_MAX) scaled = -PLUNGER_AXIS_MAX;
  adjustedValue = static_cast<int16_t>(scaled);


  int16_t currentDelayedValue = getDelayedPlungerValue(adjustedValue, currentTime);

  // Staged before the position, so both go out in the same report
  measureVelocity(sensorValue, sampleTime);
  updateVelocityAxis(getReportedVelocity());

  if (priorValue != currentDelayedValue) {
    if (config.plungerMoving) {
      if (adjustedValue > 0 && !plungerReleased) {
        currentPlungerMax = currentDelayedValue;
      }
      updateGamepadAxis(currentDelayedValue, true);
    } else {
      currentPlungerMax = 0;
      plungerReleased = false;
      if (config.disablePlungerWhenNotInUse == 1) {
        updateGamepadAxis(0);
      } else {
        updateGamepadAxis(currentDelayedValue, true);
      }
    }
    priorValue = currentDelayedValue;
  }

  plungerData[plungerDataCounter] = adjustedValue;
  plungerDataTime[plungerDataCounter] = (uint8_t)(currentTime - priorTime);
  plungerDataCounter = (plungerDataCounter + 1) % 35;
  priorTime = currentTime;
}

int16_t Plunger::getDelayedPlungerValue(int16_t sensorValue, uint32_t currentTime) {

  if (config.enablePlungerQuickRelease == 0) {
    return sensorValue;
  }
  if (config.plungerMoving == false && plungerReleased == true) {
    plungerReleased = false;
    config.updateUSB = true;
    return 0;
  }
  if ((sensorValue < 0 && config.plungerMoving == true && currentPlungerMax > 0 && truePriorValue > 161) || plungerReleased == true) {
    if (plungerReleased == false) {
      config.lastButtonState[config.plungerLaunchButton] = buttons.sendButtonPush(config.plungerLaunchButton, 1);
    } else {
      config.lastButtonState[config.plungerLaunchButton] = buttons.sendButtonPush(config.plungerLaunchButton, 0);
    }
    plungerReleased = true;
    return 0;
  }

  // 100ms delay
  uint16_t accumulatedTime = 0;
  int8_t index = (plungerDataCounter - 1 + 35) % 35;

  while (accumulatedTime < config.enablePlungerQuickRelease && index != plungerDataCounter) {
      accumulatedTime += plungerDataTime[index];
      index = (index - 1 + 35) % 35;
  }

  return plungerData[index];
}

void Plunger::updateButtonState(uint8_t& buttonState, bool condition, bool pressed) {
  if (condition && buttonState != pressed) {
    buttonState = buttons.sendButtonPush(config.plungerLaunchButton, pressed);
    config.lastButtonState[config.plungerLaunchButton] = buttonState;
  }
}

void Plunger::updateGamepadAxis(int16_t value, bool forceUpdate) {
  reportedValue = value;
  Gamepad1.setAxis(config.usbPlungerAxis, value);
  if (forceUpdate) {
    config.updateUSB = true;
  }
}

void Plunger::resetVelocity() {
  velocitySampleCount = 0;
  velocity = 0;
  strokeStart = 0;
  velocityHeld = false;
  releaseCaptured = false;
}

// Measure how fast the plunger is moving, for the Rz axis. A released plunger crosses
// its whole travel in about 30 ms, too fast for the PC to work out the speed from the
// position reports, so VPX (10.8.1 and later) can read it from an axis of its own. See
// "Plunger Velocity Input Tech Note" in the VPX docs.
//
// The units are the ones Pinscape uses, so VPX's "Pinscape plunger velocity" preset
// (12.5 p.u/s) applies: axis units per 10 ms, positive when pulling back, where 32767
// axis units is the travel from rest to fully pulled back. A real release peaks at
// about -20000.
//
// This works from the sensor reading rather than the reported position, which is
// delayed by the quick release and uses a different scale in front of the rest position.
void Plunger::measureVelocity(float sensorValue, uint32_t sampleTime) {
  float travel = config.plungerMax - config.plungerMid;
  if (!config.plungerVelocityEnabled || travel <= 0) {
    resetVelocity();
    return;
  }
  if (velocityHeld && sampleTime - velocityHoldStart >= VELOCITY_HOLD_US) {
    velocityHeld = false;
  }
  if (!plungerReleased) releaseCaptured = false;
  if (velocitySampleCount > 0 &&
      sampleTime - velocitySamples[velocitySampleCount - 1].time < VELOCITY_MIN_SAMPLE_US) {
    return;
  }

  if (velocitySampleCount == 3) {
    velocitySamples[0] = velocitySamples[1];
    velocitySamples[1] = velocitySamples[2];
    velocitySampleCount = 2;
  }
  float position = (sensorValue - config.plungerMid) / travel * PLUNGER_AXIS_MAX;
  velocitySamples[velocitySampleCount++] = {position, sampleTime};
  if (velocitySampleCount < 3) return;

  float priorSpeed = velocity;
  velocity = (position - velocitySamples[0].position) * 10000.0f / (float)(sampleTime - velocitySamples[0].time);

  if (velocity >= 0) {
    strokeStart = position;
  } else if (velocitySamples[1].position > 0 && position <= 0 && strokeStart >= VELOCITY_RELEASE_MIN_PULL &&
             !velocityHeld && !releaseCaptured) {
    // Released, and now passing the rest position, which is where it hits the ball.
    // Take the faster of the last two speeds, as this sample may already include the
    // bounce off the barrel spring. The plunger then bounces back and forth, which must
    // not launch the ball again while the quick release reports it as at rest.
    velocityHeld = true;
    velocityHoldStart = sampleTime;
    releaseCaptured = plungerReleased;
    heldVelocity = min(velocity, priorSpeed);
  }
}

int16_t Plunger::getReportedVelocity() const {
  float value = velocity;
  if (velocityHeld) {
    value = heldVelocity;
  } else if (!config.plungerMoving) {
    return 0;
  } else if (plungerReleased) {
    // After a quick release the position is reported as at rest until the plunger
    // settles, so its bouncing isn't reported as velocity either. The exception is a
    // release whose hold is about to start with the next velocity sample.
    bool holdPending = !releaseCaptured && velocity < 0 && strokeStart >= VELOCITY_RELEASE_MIN_PULL;
    if (!holdPending) return 0;
  }
  if (fabsf(value) < VELOCITY_NOISE_FLOOR) return 0;
  return (int16_t)constrain(value, -PLUNGER_AXIS_MAX, PLUNGER_AXIS_MAX);
}

void Plunger::updateVelocityAxis(int16_t value) {
  if (value == priorVelocity) return;
  Gamepad1.stageAxis(GAMEPAD_AXIS_RZ, value);
  priorVelocity = value;
  config.updateUSB = true;
}

void Plunger::sendPlungerState() {
  ConfigOut.print(F("P,"));
  ConfigOut.print((int)(truePriorValue + 0.5f));
  ConfigOut.print(F("\r\n"));
  ConfigOut.flush();
}
