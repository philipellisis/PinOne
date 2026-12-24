#include "Buttons.h"
#include <Arduino.h>
#include "ButtonReader.h"
#include "Enums.h"
#include "UsbHid.h"
#include "Globals.h"
#include "OutputTask.h"

ButtonReader buttonReader;

// Pin 18, A0 = UP
// Pin 19, A1 = RIGHT
// Pin 20, A2 = DOWN
// Pin 21, A3 = LEFT

Buttons::Buttons()
{
  // Initialize Button Pins
  buttonReader.init();
  memset(pressFunction, NO_INPUT, sizeof(pressFunction));
}

void Buttons::init()
{
  Gamepad1.begin();
  BootKeyboard.begin();
  SingleConsumer.begin();
}

bool Buttons::anyButtonHeldAtBoot()
{
  return buttonReader.steadyPressed(5, 5) != 0;
}

bool Buttons::checkChanged()
{
  // Check profile switch button hold
  if (config.profileCount > 0 && profileSwitchPressStart && config.profileSwitchHoldTime > 0 &&
      millis() - profileSwitchPressStart >= (unsigned long)config.profileSwitchHoldTime) {
    switchProfile();
    profileSwitchPressStart = millis();
  }
  if (config.buttonPressed)
  {
    return true;
  }
  if (buttonReader.update() || eventsChanged)
  {
    eventsChanged = false;
    config.buttonPressed = true;
    config.updateUSB = true;
    return true;
  }
  return false;
}

void Buttons::setEvent(input_event event, bool active)
{
  if (eventActive[event] == active) return;
  eventActive[event] = active;
  if (active)
  {
    eventInput[event] = config.eventButtons[config.activeProfile][event];
  }
  eventsChanged = true;
}

void Buttons::clearEvents()
{
  for (uint8_t e = 0; e < INPUT_EVENT_COUNT; e++)
  {
    setEvent((input_event)e, false);
  }
}

void Buttons::readInputs()
{
  uint8_t buttonPushed = 2; // 1 = a press edge happened, 0 = a release edge, 2 = none
  if (config.buttonPressed || numberButtonsPressed > 0)
  {
    // read shift register values
    uint32_t physical = 0;
    for (uint8_t i = 0; i < 24; i++)
    {
      if (!buttonReader.state(i)) physical |= 1UL << i;
    }
    if (physical & ~lastPhysical) buttonPushed = 1;
    else if (lastPhysical & ~physical) buttonPushed = 0;
    lastPhysical = physical;

    // An input is held by its switch, by any event assigned to it, or both
    uint32_t held = physical;
    for (uint8_t e = 0; e < INPUT_EVENT_COUNT; e++)
    {
      if (eventActive[e] && eventInput[e] < 32) held |= 1UL << eventInput[e];
    }

    for (uint8_t i = 0; i < 32; i++)
    {
      bool currentButtonState = (held >> i) & 1;
      if (currentButtonState != config.lastButtonState[i])
      {
        config.lastButtonState[i] = updateInput(i, currentButtonState);
      }
    }
  }
  // The light show state machine belongs to the output task, so hand it the edge
  if (buttonPushed == 1)
  {
    postOutputCommand(CMD_BUTTON_PRESSED);
  }
  else if (buttonPushed == 0)
  {
    postOutputCommand(CMD_BUTTON_RELEASED);
  }
}

// Handles a press or release of an input. Returns the state it now has, which is still
// pressed while a release is being debounced.
bool Buttons::updateInput(unsigned char i, bool currentButtonState)
{
  // Check for profile switch button press/hold
  checkProfileSwitchButton(i, currentButtonState);

  config.updateUSB = true;


  // only the physical buttons have a debounce setting
  const bool debounced = i < 24 && config.buttonKeyDebounce[i] > 0;
  if (debounced && currentButtonState == 0)
  {
    if (config.buttonKeyDebounce[i] < config.buttonDebounceCounter)
    {
      config.buttonKeyDebounce[i]++;
      return 1;
    }
    else
    {
      config.buttonKeyDebounce[i] = 1;
      numberButtonsPressed--;
    }
  }
  else if (debounced && currentButtonState == 1)
  {
    numberButtonsPressed++;
  }

  if (currentButtonState)
  {
    pressInput(i);
  }
  else
  {
    releaseInput(i);
  }

  // trigger solenoid or IR command if needed
  for (uint8_t j = 0; j < 4; j++)
  {
    if (config.solenoidButtonMap[j] > 0 && config.solenoidButtonMap[j] - 1 == i)
    {
      if (config.solenoidOutputMap[j] > 0 && !(currentButtonState && isButtonLocked(i)))
      {
        outputs.requestOutput(config.solenoidOutputMap[j] - 1, currentButtonState ? 255 : 0);
      }
    }
  }

  // Trigger IR command on button press (rising edge only). IR transmit blocks
  // until the RMT transfer finishes, so it runs on the output task.
  if (currentButtonState && config.irOutputPin < 15 && config.irButton == i && !isButtonLocked(i))
  {
    postOutputCommand(CMD_IR_SEND, config.irOutputPin);
  }
  return currentButtonState;
}

// True when the button lock is engaged and this button isn't in the allowed set.
// The lock button itself is never blocked, so it can always unlock.
bool Buttons::isButtonLocked(unsigned char button)
{
  if (!config.buttonLockActive || button > 31) return false;
  if (config.buttonLockButton < 64 && button == config.buttonLockButton % 32) return false;
  return ((config.buttonLockAllowedMask >> button) & 1) == 0;
}

// True when the shift button is held and this input does something else while it is
bool Buttons::shiftHeldFor(unsigned char i) const
{
  return config.shiftButton < 24 && i != config.shiftButton &&
         config.shiftRemap[i] > 0 && config.lastButtonState[config.shiftButton];
}

// Runs the function of the night mode or button lock button. Returns false when the
// input has neither, so it is an ordinary button.
bool Buttons::specialFunction(unsigned char input, bool pressed)
{
  // night mode
  // mod 32 so that the button number is always between 0 and 31
  if (config.nightModeButton < 64 && input == config.nightModeButton % 32)
  {
    if (config.nightModeButton < 32)
    {
      config.nightMode = pressed;
    }
    else if (pressed)
    {
      config.nightMode = !config.nightMode;
    }
    return true;
  }

  // button lock toggle (same encoding as night mode)
  if (config.buttonLockButton < 64 && input == config.buttonLockButton % 32)
  {
    if (config.buttonLockButton < 32)
    {
      config.buttonLockActive = pressed;
    }
    else if (pressed)
    {
      config.buttonLockActive = !config.buttonLockActive;
    }
    return true;
  }
  return false;
}

void Buttons::pressInput(unsigned char i)
{
  const bool shifted = shiftHeldFor(i);
  unsigned char button = shifted ? config.shiftRemap[i] : config.buttonRemap[i];
  unsigned char key = shifted ? config.shiftKeyboard[config.activeProfile][i]
                              : config.profileKeyboard(config.activeProfile)[i];
  shiftedPress[i] = shifted;

  // Night mode and button lock belong to an input. A shifted press has left its own
  // input's function behind, but one that sends 25-32 runs the function of that input:
  // they have no switch of their own, so shift is how a button reaches them.
  unsigned char function = i;
  if (shifted)
  {
    function = button > 24 ? button - 1 : NO_INPUT;
  }
  if (function != NO_INPUT && specialFunction(function, true))
  {
    // Don't process this button as a joystick/keyboard press
    pressFunction[i] = function;
    return;
  }

  // While locked, swallow presses of buttons that aren't in the allowed set
  if (isButtonLocked(function != NO_INPUT ? function : i))
  {
    return;
  }

  config.activeButton[i] = button;
  config.activeKey[i] = key;

  // Mode 1 or 2: send the keyboard key (if one is mapped). Mode 0 always sends gamepad,
  // mode 2 always sends gamepad in addition to keyboard, and mode 1 falls back to
  // gamepad when there's no keyboard mapping
  const unsigned char keyboardMode = config.disableButtonPressWhenKeyboardEnabled;
  if (key > 0 && (keyboardMode == 1 || keyboardMode == 2))
  {
    processKeyboardAction(key, true);
  }
  if (keyboardMode == 0 || keyboardMode == 2 || key == 0)
  {
    Gamepad1.press(button);
  }
}

// Releases what the press sent, whatever shift, the profile or the lock are now
void Buttons::releaseInput(unsigned char i)
{
  if (pressFunction[i] != NO_INPUT)
  {
    specialFunction(pressFunction[i], false);
    pressFunction[i] = NO_INPUT;
  }

  const unsigned char button = config.activeButton[i];
  const unsigned char key = config.activeKey[i];
  config.activeButton[i] = 0;
  config.activeKey[i] = 0;
  if (button == 0) return; // the press was swallowed

  // Several inputs can send the same button or key: keep it down while another one does
  const bool keyOnly = config.disableButtonPressWhenKeyboardEnabled == 1;
  bool buttonHeld = false;
  bool keyHeld = false;
  for (uint8_t j = 0; j < 32; j++)
  {
    if (config.activeButton[j] == 0) continue;
    if (config.activeButton[j] == button && !(keyOnly && config.activeKey[j] > 0)) buttonHeld = true;
    if (config.activeKey[j] == key) keyHeld = true;
  }
  if (key > 0 && !keyHeld)
  {
    processKeyboardAction(key, false);
  }
  if (!buttonHeld)
  {
    Gamepad1.release(button);
  }
}

// The gamepad / keyboard reports are built from press and release events. Each release
// has to find the same button the press set (see releaseInput()), and one that goes wrong,
// for example because the settings changed in between, would leave the bit set in the
// report for good, while the config tool, which shows the real button state, saw nothing
// pressed. Once every input has been up for a moment the reports are cleared.
void Buttons::reconcile()
{
  for (uint8_t i = 0; i < 32; i++)
  {
    if (config.lastButtonState[i])
    {
      idleSince = 0;
      return;
    }
  }
  unsigned long now = millis();
  if (idleSince == 0)
  {
    idleSince = now;
    return;
  }
  if (now - idleSince < 100)
  {
    return; // a release may still be on its way
  }
  if (numberButtonsPressed != 0)
  {
    numberButtonsPressed = 0;
  }
  bool fixed = Gamepad1.clearButtons();
  fixed |= BootKeyboard.releaseAll();
  fixed |= SingleConsumer.releaseAll();
  for (uint8_t i = 0; i < 32; i++)
  {
    config.activeButton[i] = 0;
    config.activeKey[i] = 0;
    pressFunction[i] = NO_INPUT;
  }
  if (fixed)
  {
    config.updateUSB = true;
  }
}

void Buttons::sendButtonState()
{
  // Inputs 25-32 have no switch: besides events, show them while a shifted press sends them
  uint32_t shiftedTo = 0;
  for (uint8_t i = 0; i < 32; i++)
  {
    if (config.lastButtonState[i] && shiftedPress[i] && config.shiftRemap[i] > 24)
    {
      shiftedTo |= 1UL << (config.shiftRemap[i] - 1);
    }
  }
  ConfigOut.print(F("B,"));
  for (uint8_t i = 0; i < 32; i++)
  {
    ConfigOut.print(config.lastButtonState[i] || ((shiftedTo >> i) & 1));
    ConfigOut.print(F(","));
  }
  // 33rd value: button lock state
  ConfigOut.print(config.buttonLockActive);
  ConfigOut.print(F("\r\n"));
  ConfigOut.flush();
}
void Buttons::processKeyboardAction(unsigned char keyCode, bool pressed) {
  if (keyCode > 251) {
    handleMediaKey(keyCode, pressed);
  } else {
    if (pressed) {
      BootKeyboard.press(KeyboardKeycode(keyCode));
    } else {
      BootKeyboard.release(KeyboardKeycode(keyCode));
    }
  }
}

void Buttons::handleMediaKey(unsigned char keyCode, bool pressed) {
  if (keyCode == 252) {
    if (pressed) SingleConsumer.press(MEDIA_VOLUME_MUTE);
    else SingleConsumer.release(MEDIA_VOLUME_MUTE);
  } else if (keyCode == 253) {
    if (pressed) SingleConsumer.press(MEDIA_VOLUME_DOWN);
    else SingleConsumer.release(MEDIA_VOLUME_DOWN);
  } else if (keyCode == 254) {
    if (pressed) SingleConsumer.press(MEDIA_VOLUME_UP);
    else SingleConsumer.release(MEDIA_VOLUME_UP);
  }
}

void Buttons::checkProfileSwitchButton(unsigned char buttonIndex, bool currentButtonState) {
  if (buttonIndex != config.profileSwitchButton) return;
  if (currentButtonState) {
    // Immediate mode (hold time 0): switch once per press, on the rising edge
    if (config.profileCount > 0 && config.profileSwitchHoldTime == 0 && !profileSwitchImmediateFired) {
      switchProfile();
      profileSwitchImmediateFired = true;
    }
    profileSwitchPressStart = millis();
  } else {
    profileSwitchPressStart = 0;
    profileSwitchImmediateFired = false;
  }
}

void Buttons::switchProfile() {
  // Anything held now releases what it pressed under the old profile (see releaseInput())
  config.activeProfile = (config.activeProfile + 1) % (config.profileCount + 1);
  notifyProfileChange(config.activeProfile);
}

void Buttons::notifyProfileChange(unsigned char profileIndex) {
  // The pulse/flash blocks for hundreds of ms, so it runs on the output task
  postOutputCommand(CMD_PROFILE_NOTIFY, profileIndex);
}
