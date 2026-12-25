#include "LedStrips.h"
#include <esp_chip_info.h>
#include <esp_efuse.h>
#include <esp_efuse_table.h>
#include <esp_heap_caps.h>
#include <esp_lcd_io_i80.h>
#include <esp_rom_gpio.h>
#include <soc/gpio_sig_map.h>
#include "esp32-hal-tinyusb.h"
#include "Enums.h"
#include "LedEncoder.h"
#include "UsbHid.h"

namespace {

const uint8_t STRIP_PINS[NUM_LED_STRIPS] = LED_STRIP_PINS;

// Below the output task (2), so filling the strips never holds up the outputs, and on its
// core, so it never holds up the input pass
const UBaseType_t LED_TASK_PRIORITY = 1;
const uint32_t LED_TASK_STACK = 4096;
const uint8_t TEST_QUEUE_LENGTH = 16;
const uint8_t LEGACY_QUEUE_LENGTH = 64;

// Strips whose pin isn't taken by PSRAM inside the module. The modules without PSRAM have
// them all. Driving a pin that PSRAM shares with the flash would crash the board.
uint16_t findUsablePins() {
  esp_chip_info_t info;
  esp_chip_info(&info);
  uint8_t psram = 0;
  if (info.features & CHIP_FEATURE_EMB_PSRAM) {
    esp_efuse_read_field_blob(ESP_EFUSE_PSRAM_CAP, &psram, 2);
    if (psram == 0) psram = 1;  // has some, of a size this field doesn't tell
  }
  const bool octal = psram != 0 && psram != 2;  // 2 = 2 MB, the only quad PSRAM
  uint16_t mask = 0;
  for (uint8_t i = 0; i < NUM_LED_STRIPS; i++) {
    const uint8_t pin = STRIP_PINS[i];
    if (psram != 0 && pin == 26) continue;
    if (octal && pin >= 33 && pin <= 37) continue;
    mask |= 1u << i;
  }
  return mask;
}

}  // namespace

void LedStrips::begin() {
  _usablePins = findUsablePins();
  _testFrames = xQueueCreate(TEST_QUEUE_LENGTH, TEST_FRAME_SIZE);
  _legacyFrames = xQueueCreate(LEGACY_QUEUE_LENGTH, 9);
  _sent = xSemaphoreCreateBinary();
  if (!_testFrames || !_legacyFrames || !_sent) return;
  xSemaphoreGive(_sent);
  xTaskCreatePinnedToCore(taskEntry, "leds", LED_TASK_STACK, this, LED_TASK_PRIORITY, nullptr, 0);
}

void LedStrips::taskEntry(void* self) {
  static_cast<LedStrips*>(self)->task();
}

void LedStrips::task() {
  static uint8_t data[512];
  static uint8_t frame[TEST_FRAME_SIZE];
  for (;;) {
    // DOF waits for the answer to each strip, so there is never more than one strip here
    for (uint8_t n = 0; n < 8 && ComSerial.available() > 0; n++) {
      const size_t count = ComSerial.read(data, sizeof(data));
      _protocol.feed(data, count, millis());
    }
    _protocol.tick(millis());

    while (xQueueReceive(_testFrames, frame, 0) == pdTRUE) {
      handleTestFrame(frame);
    }
    if (_testing && millis() - _lastTestMs > TEST_TIMEOUT_MS) {
      endTest();
    }
    vTaskDelay(1);
  }
}

// ---- config tool test ----

void LedStrips::queueTestFrame(const uint8_t* frame) {
  if (_testFrames) xQueueSend(_testFrames, frame, pdMS_TO_TICKS(20));
}

bool LedStrips::takeTestStatus(char* text, size_t size) {
  const uint8_t result = _testResult;
  if (result == 0) return false;
  _testResult = 0;
  snprintf(text, size, "L,%u,%u,%u\r\n", result, MAX_LEDS_PER_STRIP, _usablePins);
  return true;
}

void LedStrips::handleTestFrame(const uint8_t* frame) {
  const uint8_t op = frame[3];
  const uint8_t strip = frame[4];
  const uint8_t* data = frame + 9;

  if (op == LED_TEST_BEGIN) {
    if (_dofSeen && millis() - _lastDofMs < DOF_ACTIVE_MS) {
      _testResult = LED_TEST_DOF_ACTIVE;
      return;
    }
    if (_testing) endTest();
    if (!reserve(((uint16_t)frame[4] << 8) | frame[5])) {
      _testResult = LED_TEST_NO_MEMORY;
      return;
    }
    blank();
    _testing = true;
    _lastTestMs = millis();
    _testResult = LED_TEST_OK;
    return;
  }
  if (!_testing) return;  // ended, by DOF for example
  _lastTestMs = millis();

  switch (op) {
    case LED_TEST_END:
      endTest();
      break;
    case LED_TEST_LEDS: {
      const uint16_t first = ((uint16_t)frame[5] << 8) | frame[6];
      const uint8_t count = min<uint8_t>(frame[7], (TEST_FRAME_SIZE - 9) / 3);
      for (uint8_t i = 0; i < count; i++) write(strip, first + i, data + i * 3);
      break;
    }
    case LED_TEST_FILL: {
      const uint16_t first = ((uint16_t)frame[5] << 8) | frame[6];
      const uint16_t count = ((uint16_t)frame[7] << 8) | frame[8];
      for (uint16_t i = 0; i < count && write(strip, first + i, data); i++) {}
      break;
    }
    case LED_TEST_SHOW:
      send();
      break;
  }
}

void LedStrips::endTest() {
  _testing = false;
  blank();
  send();
  memset(_lengths, 0, sizeof(_lengths));
}

// ---- DOF ----

// DOF always wins over a test: it only checks its answers, not what the LEDs show
void LedStrips::dofActivity() {
  _dofSeen = true;
  _lastDofMs = millis();
  if (_testing) endTest();
}

uint16_t LedStrips::maxLedsPerStrip() {
  return MAX_LEDS_PER_STRIP;
}

bool LedStrips::setLedsPerStrip(uint16_t leds) {
  dofActivity();
  memset(_lengths, 0, sizeof(_lengths));
  return reserve(leds);
}

bool LedStrips::setStripLength(uint8_t strip, uint16_t leds) {
  if (!usable(strip) || leds > _capacity) return false;
  _lengths[strip] = leds;
  return true;
}

bool LedStrips::setLed(uint8_t strip, uint16_t index, const uint8_t* rgb) {
  if (index == 0) dofActivity();
  return write(strip, index, rgb);
}

bool LedStrips::clear() {
  dofActivity();
  blank();
  return true;
}

bool LedStrips::show() {
  dofActivity();
  return send();
}

// All LEDs red, green, blue. DOF gives this 2 seconds.
bool LedStrips::test() {
  dofActivity();
  static const uint8_t COLORS[3][3] = {{0, 40, 0}, {40, 0, 0}, {0, 0, 40}};  // GRB
  bool ok = true;
  for (uint8_t c = 0; c < 3; c++) {
    for (uint8_t s = 0; s < NUM_LED_STRIPS; s++) {
      for (uint16_t i = 0; i < _lengths[s]; i++) write(s, i, COLORS[c]);
    }
    ok = send() && ok;
    delay(500);
  }
  blank();
  return send() && ok;
}

void LedStrips::reply(const uint8_t* data, size_t length) {
  // Not ComSerial.write(): that sends nothing while the PC has DTR off, which is how DOF
  // opens the port unless Cabinet.xml says otherwise
  tud_cdc_n_write(0, data, length);
  tud_cdc_n_write_flush(0);
}

void LedStrips::legacyFrame(const uint8_t* frame) {
  xQueueSend(_legacyFrames, frame, 0);
}

bool LedStrips::nextLegacyFrame(uint8_t* frame) {
  return _legacyFrames && xQueueReceive(_legacyFrames, frame, 0) == pdTRUE;
}

// ---- colors ----

// Makes room for strips of this many LEDs. Never shrinks.
bool LedStrips::reserve(uint16_t leds) {
  if (leds == 0 || leds > MAX_LEDS_PER_STRIP) return false;
  if (leds <= _capacity) return true;
  free(_colors);
  _colors = nullptr;
  _capacity = 0;
  const size_t size = (size_t)NUM_LED_STRIPS * leds * 3;
  if (heap_caps_get_free_size(MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT) < size + HEAP_RESERVE) return false;
  _colors = (uint8_t*)calloc(size, 1);
  if (!_colors) return false;
  _capacity = leds;
  return true;
}

bool LedStrips::write(uint8_t strip, uint16_t index, const uint8_t* rgb) {
  if (!usable(strip) || index >= _capacity) return false;
  memcpy(_colors + ((size_t)strip * _capacity + index) * 3, rgb, 3);
  if (index >= _lengths[strip]) _lengths[strip] = index + 1;
  return true;
}

void LedStrips::blank() {
  if (_colors) memset(_colors, 0, (size_t)NUM_LED_STRIPS * _capacity * 3);
}

// ---- output ----

// Starts sending the colors to the strips. The colors can change again as soon as this
// returns. False when there isn't enough memory for the transfer.
bool LedStrips::send() {
  uint8_t strips = 0;  // up to and including the last one with LEDs
  uint16_t leds = 0;
  for (uint8_t s = 0; s < NUM_LED_STRIPS; s++) {
    if (_lengths[s] == 0) continue;
    strips = s + 1;
    leds = max(leds, _lengths[s]);
  }
  if (leds == 0) return true;

  // An 8 bit bus needs half the memory, so it is worth it when strips 9 and 10 are unused
  const uint8_t width = strips <= 8 ? 8 : 16;
  const size_t bytes = ledWords(leds) * (width / 8);
  waitSent();
  if ((_busWidth != width || _dmaSize < bytes) && !setupBus(width, bytes)) {
    xSemaphoreGive(_sent);
    return false;
  }
  if (width == 8) {
    ledEncode<uint8_t>(_colors, _capacity, _lengths, strips, leds, _dma);
  } else {
    ledEncode<uint16_t>(_colors, _capacity, _lengths, strips, leds, (uint16_t*)_dma);
  }
  connectPins();
  // A strip shows its colors once its line has been low for a while. The last word sent is
  // low and the lines stay that way, so a pause before the next transfer is all it takes.
  delayMicroseconds(LATCH_US);
  if (esp_lcd_panel_io_tx_color(_io, -1, _dma, bytes) != ESP_OK) {
    xSemaphoreGive(_sent);
    return false;
  }
  return true;
}

// Takes _sent: the caller gives it back, or starts a transfer that does
void LedStrips::waitSent() {
  xSemaphoreTake(_sent, pdMS_TO_TICKS(100));
}

bool LedStrips::sentCallback(esp_lcd_panel_io_handle_t io, esp_lcd_panel_io_event_data_t* event, void* self) {
  BaseType_t woken = pdFALSE;
  xSemaphoreGiveFromISR(static_cast<LedStrips*>(self)->_sent, &woken);
  return woken == pdTRUE;
}

bool LedStrips::setupBus(uint8_t width, size_t bytes) {
  releaseBus();
  const uint32_t caps = MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT;
  if (heap_caps_get_free_size(caps) < bytes + HEAP_RESERVE) return false;
  _dma = (uint8_t*)heap_caps_aligned_alloc(16, bytes, caps | MALLOC_CAP_DMA);  // the burst size below
  if (!_dma) return false;
  _dmaSize = bytes;

  // The driver wants a pin for every line, also the ones the strips don't need (the unused
  // data lines, the clock and D/C). There are none to spare, so give it the first usable
  // strip pin for all of them and connect the strips to their own data line afterwards.
  uint8_t first = 0;
  while (!usable(first)) first++;
  esp_lcd_i80_bus_config_t bus = {};
  bus.dc_gpio_num = STRIP_PINS[first];
  bus.wr_gpio_num = STRIP_PINS[first];
  bus.clk_src = LCD_CLK_SRC_PLL160M;
  for (uint8_t i = 0; i < width; i++) bus.data_gpio_nums[i] = STRIP_PINS[first];
  bus.bus_width = width;
  bus.max_transfer_bytes = bytes;
  bus.dma_burst_size = 16;
  if (esp_lcd_new_i80_bus(&bus, &_bus) != ESP_OK) {
    _bus = nullptr;
    releaseBus();
    return false;
  }

  esp_lcd_panel_io_i80_config_t io = {};
  io.cs_gpio_num = -1;
  io.pclk_hz = LED_CLOCK_HZ;
  io.trans_queue_depth = 1;
  io.on_color_trans_done = sentCallback;
  io.user_ctx = this;
  io.lcd_cmd_bits = 8;
  io.lcd_param_bits = 8;
  if (esp_lcd_new_panel_io_i80(_bus, &io, &_io) != ESP_OK) {
    _io = nullptr;
    releaseBus();
    return false;
  }

  pinMode(STRIP_PINS[first], INPUT);  // take back the pin
  _connected = 0;
  _busWidth = width;
  return true;
}

// Connects the pin of every strip that has LEDs and isn't connected yet
void LedStrips::connectPins() {
  for (uint8_t i = 0; i < NUM_LED_STRIPS; i++) {
    if (_lengths[i] == 0 || !usable(i) || (_connected >> i) & 1) continue;
    pinMode(STRIP_PINS[i], OUTPUT);
    esp_rom_gpio_connect_out_signal(STRIP_PINS[i], LCD_DATA_OUT0_IDX + i, false, false);
    _connected |= 1u << i;
  }
}

void LedStrips::releaseBus() {
  if (_io) esp_lcd_panel_io_del(_io);
  if (_bus) esp_lcd_del_i80_bus(_bus);
  _io = nullptr;
  _bus = nullptr;
  heap_caps_free(_dma);
  _dma = nullptr;
  _dmaSize = 0;
  _busWidth = 0;
}
