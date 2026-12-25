#ifndef LED_STRIPS_H
#define LED_STRIPS_H
#include <Arduino.h>
#include "esp_lcd_panel_io.h"
#include "LedProtocol.h"
#include "Pins.h"

// Addressable LEDs (WS2811/WS2812 type) on up to 10 strip outputs.
//
// DOF sends the colors over the USB COM port, where the board acts as DOF's "Wemos D1"
// strip controller (see LedProtocol.h), next to the normal outputs on the HID channel.
// The config tool tests the strips over the HID channel instead, so the COM port stays
// free for DOF (see the LED_TEST frames below).
//
// All strips are sent at the same time by the LCD peripheral with DMA. Nothing is set up,
// and no pin is driven, until DOF or the config tool uses a strip.
//
// Everything runs on its own task, which is also the only reader of the COM port. The old
// serial DOF frames that come in there are passed on to Communication.
class LedStrips : private LedProtocolHandler {
  public:
    static const uint16_t MAX_LEDS_PER_STRIP = 600;

    LedStrips() : _protocol(*this) {}
    void begin();  // starts the task

    // LED test frame from the config tool: a whole 63 byte HID report,
    // [0, 250, LED_TEST, op, a, b, c, d, e, data...]
    //   LED_TEST_END
    //   LED_TEST_BEGIN   a b = LEDs on the longest strip. Answered with a status line.
    //   LED_TEST_LEDS    a = strip, b c = first LED, d = count (up to 18), data = 3 bytes each
    //   LED_TEST_FILL    a = strip, b c = first LED, d e = count, data = 3 bytes
    //   LED_TEST_SHOW    also keeps the test alive
    // Without a frame for TEST_TIMEOUT_MS the test ends by itself.
    static const uint8_t TEST_FRAME_SIZE = 63;
    void queueTestFrame(const uint8_t* frame);

    // The answer to LED_TEST_BEGIN, once: "L,<result>,<max LEDs per strip>,<usable strips
    // as a bit mask>\r\n", with result one of led_test_result
    bool takeTestStatus(char* text, size_t size);

    // Next old serial DOF frame (9 bytes), if there is one
    bool nextLegacyFrame(uint8_t* frame);

  private:
    static const uint32_t TEST_TIMEOUT_MS = 3000;
    static const uint32_t DOF_ACTIVE_MS = 2000;
    // Heap left for the rest of the firmware (Bluetooth and Wi-Fi allocate as they go)
    static const size_t HEAP_RESERVE = 40000;
    // The LEDs show the new colors after the line has been low this long
    static const uint32_t LATCH_US = 300;

    LedProtocol _protocol;
    QueueHandle_t _testFrames = nullptr;
    QueueHandle_t _legacyFrames = nullptr;

    // Colors: NUM_LED_STRIPS * _capacity * 3 bytes
    uint8_t* _colors = nullptr;
    uint16_t _capacity = 0;
    uint16_t _lengths[NUM_LED_STRIPS] = {0};
    uint16_t _usablePins = 0;

    // LCD peripheral
    esp_lcd_i80_bus_handle_t _bus = nullptr;
    esp_lcd_panel_io_handle_t _io = nullptr;
    uint8_t* _dma = nullptr;
    size_t _dmaSize = 0;
    uint8_t _busWidth = 0;
    uint16_t _connected = 0;  // strips whose pin is connected to the peripheral, bit mask
    SemaphoreHandle_t _sent = nullptr;  // available when no transfer is running

    bool _testing = false;
    uint32_t _lastTestMs = 0;
    bool _dofSeen = false;
    uint32_t _lastDofMs = 0;
    volatile uint8_t _testResult = 0;  // led_test_result waiting to be sent, 0 = none

    static void taskEntry(void* self);
    void task();
    void handleTestFrame(const uint8_t* frame);
    void endTest();
    void dofActivity();

    bool reserve(uint16_t leds);
    bool usable(uint8_t strip) const { return strip < NUM_LED_STRIPS && (_usablePins >> strip) & 1; }
    bool write(uint8_t strip, uint16_t index, const uint8_t* rgb);
    void blank();
    bool send();
    bool setupBus(uint8_t width, size_t bytes);
    void releaseBus();
    void connectPins();
    void waitSent();
    static bool sentCallback(esp_lcd_panel_io_handle_t io, esp_lcd_panel_io_event_data_t* event, void* self);

    // LedProtocolHandler, for DOF
    uint16_t maxLedsPerStrip() override;
    bool setLedsPerStrip(uint16_t leds) override;
    bool setStripLength(uint8_t strip, uint16_t leds) override;
    bool setLed(uint8_t strip, uint16_t index, const uint8_t* rgb) override;
    bool clear() override;
    bool show() override;
    bool test() override;
    void reply(const uint8_t* data, size_t length) override;
    void legacyFrame(const uint8_t* frame) override;
};

#endif
