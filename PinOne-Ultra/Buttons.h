#ifndef BUTTON_H
#define BUTTON_H
#include <Arduino.h>
#include "Config.h"
#include "Outputs.h"
#include "Enums.h"


class Buttons {

  public:
    Buttons();
    void readInputs();
    bool checkChanged();
    unsigned char numberButtonsPressed = 0;
    void init();
    // True if any physical button is held down. For the power-up check in
    // setup(): holding a button boots in normal USB mode even when XInput mode
    // is selected. Takes about 20 ms.
    bool anyButtonHeldAtBoot();
    void sendButtonState();
    // Plunger and accelerometer events press the input assigned to them in the active
    // profile, exactly like a real button would. The input is picked when the event
    // starts and released when it ends. Setting the same state again does nothing.
    void setEvent(input_event event, bool active);
    // Drop every event, for when the assignments change
    void clearEvents();
    // Safety net: when no physical button is held any more, nothing may stay pressed in
    // the USB reports either. Call every pass.
    void reconcile();


  private:
    static const unsigned char NO_INPUT = 255;
    bool eventActive[INPUT_EVENT_COUNT] = {};
    unsigned char eventInput[INPUT_EVENT_COUNT] = {};  // valid while the event is active
    bool eventsChanged = false;
    uint32_t lastPhysical = 0;  // physical buttons held on the last pass
    // Per held input: the input whose special function (night mode, button lock) this
    // press runs, or NO_INPUT. See pressInput().
    unsigned char pressFunction[32];
    bool shiftedPress[32] = {};
    unsigned long profileSwitchPressStart = 0;
    unsigned long idleSince = 0;
    bool profileSwitchImmediateFired = false;

    bool isButtonLocked(unsigned char button);
    bool updateInput(unsigned char i, bool currentButtonState);
    bool shiftHeldFor(unsigned char i) const;
    void pressInput(unsigned char i);
    void releaseInput(unsigned char i);
    bool specialFunction(unsigned char input, bool pressed);
    void handleMediaKey(unsigned char keyCode, bool pressed);
    void processKeyboardAction(unsigned char keyCode, bool pressed);
    void checkProfileSwitchButton(unsigned char buttonIndex, bool currentButtonState);
    void switchProfile();
    void notifyProfileChange(unsigned char profileIndex);
};

#endif
