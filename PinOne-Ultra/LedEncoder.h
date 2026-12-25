#ifndef LED_ENCODER_H
#define LED_ENCODER_H
#include <stddef.h>
#include <stdint.h>

// Turns the LED colors of up to 16 strips into what the LCD peripheral clocks out: each
// strip is one data line, so bit n of every word belongs to strip n. One LED bit is three
// words of 375 ns: high, the bit itself, low. A 0 is then 375 ns high and 750 ns low, a 1
// is 750 ns high and 375 ns low, which suits WS2811, WS2812(B) and SK6812.
//
// No Arduino or ESP-IDF code in here, so tests/ can build it on a PC.

const uint32_t LED_CLOCK_HZ = 2666666;
const size_t LED_WORDS_PER_LED = 24 * 3;
// Low words around the data, so the lines are low when the transfer starts and ends
const size_t LED_PADDING_WORDS = 16;

inline size_t ledWords(uint16_t leds) {
  return leds * LED_WORDS_PER_LED + 2 * LED_PADDING_WORDS;
}

// colors: strips * stride * 3 bytes, strip after strip. lengths: LEDs on each strip.
// Word is uint8_t for up to 8 strips, uint16_t for up to 16.
template <typename Word>
void ledEncode(const uint8_t* colors, uint16_t stride, const uint16_t* lengths, uint8_t strips,
               uint16_t leds, Word* out) {
  for (size_t i = 0; i < LED_PADDING_WORDS; i++) *out++ = 0;
  for (uint16_t led = 0; led < leds; led++) {
    Word active = 0;  // strips that still have an LED here; the line of the others stays low
    for (uint8_t s = 0; s < strips; s++) {
      if (led < lengths[s]) active |= (Word)(1u << s);
    }
    for (uint8_t c = 0; c < 3; c++) {
      Word bits[8] = {0};
      for (uint8_t s = 0; s < strips; s++) {
        if (!(active & (1u << s))) continue;
        const uint8_t value = colors[((size_t)s * stride + led) * 3 + c];
        for (uint8_t b = 0; b < 8; b++) {
          bits[b] |= (Word)(((value >> (7 - b)) & 1u) << s);
        }
      }
      for (uint8_t b = 0; b < 8; b++) {
        *out++ = active;
        *out++ = bits[b];
        *out++ = 0;
      }
    }
  }
  for (size_t i = 0; i < LED_PADDING_WORDS; i++) *out++ = 0;
}

#endif
