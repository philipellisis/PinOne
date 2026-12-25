#ifndef ENUMS_H
#define ENUMS_H
enum admin_type {
    BUTTONS = 1,
    OUTPUTS = 2,
    PLUNGER = 3,
    ACCEL = 4,
    SEND_CONFIG = 5,
    GET_CONFIG = 6,
    SET_PLUNGER = 7,
    OFF = 255,
    CONNECT = 8,
    SAVE_CONFIG = 9,
    SET_ACCEL = 10,
    VERSION = 11,
    RESET = 12,
    SET_BLE_MAP = 13,
    CLEAR_BLE_BONDS = 14,
    WIFI_STATUS = 15,
    SET_NIGHT_MODE = 16, // next byte: 0 = off, 1 = on
    LED_TEST = 17, // next byte: led_test_op. Uses the whole report, see LedStrips.h
};

enum led_test_op {
  LED_TEST_END = 0,
  LED_TEST_BEGIN = 1,
  LED_TEST_LEDS = 2,
  LED_TEST_FILL = 3,
  LED_TEST_SHOW = 4,
};

// Answer to LED_TEST_BEGIN
enum led_test_result {
  LED_TEST_OK = 1,
  LED_TEST_NO_MEMORY = 2,
  LED_TEST_DOF_ACTIVE = 3, // DOF is sending to the strips
};

  // 1 means an output has been received and waiting to reset timer
  // 2 means an input has been received and lights are on high
  // 3 means an input is ready -- it will also be here when in random mode if it sits here for too long
  // 4 means an input has been received and lights are on low
  // 5 means an output has been received in the last 10 seconds
  // 6 means it's in random mode and just waiting for the next update
  // 7 means input has been recieved and lights are on high, waiting for button to be depressed
enum light_show_state {
  LS_DISABLED = 0,
  OUTPUT_RECEIVED_RESET_TIMER = 1,
  INPUT_RECEIVED_SET_LIGHTS_LOW = 2,
  WAITING_INPUT = 3,
  INPUT_RECEIVED_SET_LIGHTS_HIGH = 4,
  INPUT_RECEIVED_BUTTON_STILL_PRESSED = 7,
  OUTPUT_RECEIVED = 5,
  IN_RANDOM_MODE_WAITING_INPUT = 6

};
enum output_type {
  NONE = 0,
  NOISY = 1,
  LIGHT_SHOW_MEDIUM = 2,
  LIGHT_SHOW_HIGH = 3,
  SHARED = 4,
};

enum eeprom {
  PLUNGER_MIN = 1,
  PLUNGER_MAX = 2,
  LEFT_FLIPPER = 3,
  RIGHT_FLIPPER = 4,
  OUTPUT_X_MAX_ON = 100, // max of 3 expansion boards -- 16, 32, 48
  OUTPUT_X_MAX_TIME = 200, // max of 3 expansion boards -- 16, 32, 48
};

// Plunger and accelerometer events that press an input (see Config::eventButtons).
// The order is the storage and transfer order, shared with the config tool.
enum input_event {
  EVENT_PLUNGER_LAUNCH = 0, // quick release
  EVENT_PLUNGER_MAX = 1,    // pulled all the way out
  EVENT_PLUNGER_MIN = 2,    // pushed all the way in
  EVENT_TILT_UP = 3,
  EVENT_TILT_DOWN = 4,
  EVENT_TILT_LEFT = 5,
  EVENT_TILT_RIGHT = 6,
  INPUT_EVENT_COUNT = 7
};

enum accel_direction {
  BACK = 0,
  RIGHT = 1,
  FORWARD = 2,
  LEFT = 3,
  UP_BACK = 4,
  UP_RIGHT = 5,
  UP_FORWARD = 6,
  UP_LEFT = 7,
};

#endif
