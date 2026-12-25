#ifndef LED_PROTOCOL_H
#define LED_PROTOCOL_H
#include <stddef.h>
#include <stdint.h>

// Serial protocol of DOF's addressable LED controllers (TeensyStripController and
// WemosD1MPStripController in DirectOutput and libdof), spoken on the USB COM port. The
// board answers like one of those, so DOF drives the strips without any changes to DOF.
//
//   0                          handshake             -> 'N'
//   'M'                        max LEDs per strip    -> hi lo 'A'
//   'L' hi lo                  LEDs per strip        -> 'A'
//   'Z' strip last hi lo       length of one strip   -> 'A'
//   'R' pos(2) count(2) rgb..  set LEDs              -> 'A'
//   'Q' pos(2) runs(2) leds(2) then runs of [n r g b]-> 'A'
//   'C'                        clear                 -> 'A'
//   'O'                        show                  -> 'A'
//   'T'                        test                  -> 'A'
//
// pos counts LEDs over all strips, each taking the length set with 'L'. A command that
// can't be done is answered with 'N'.
//
// The same port also takes the old serial DOF frames, [0, 200-208 or 250-253, 7 bytes].
// Both start with a 0, so what follows it decides: DOF's handshake 0 is always sent on its
// own. Until there has been a handshake, everything but those frames is ignored.
//
// No Arduino or ESP-IDF code in here, so tests/ can build it on a PC.

class LedProtocolHandler {
  public:
    virtual ~LedProtocolHandler() {}
    virtual uint16_t maxLedsPerStrip() = 0;
    virtual bool setLedsPerStrip(uint16_t leds) = 0;
    virtual bool setStripLength(uint8_t strip, uint16_t leds) = 0;
    // Bytes are in the order the strip wants them; false when it is outside the strips
    virtual bool setLed(uint8_t strip, uint16_t index, const uint8_t* rgb) = 0;
    virtual bool clear() = 0;
    virtual bool show() = 0;
    virtual bool test() = 0;
    virtual void reply(const uint8_t* data, size_t length) = 0;
    virtual void legacyFrame(const uint8_t* frame) = 0;  // 9 bytes
};

class LedProtocol {
  public:
    explicit LedProtocol(LedProtocolHandler& handler) : _handler(handler) {}
    // Everything that has arrived since the last call. Bytes sent separately by the PC
    // should come in separate calls, see looksLikeHandshake().
    void feed(const uint8_t* data, size_t length, uint32_t nowMs);
    // Call regularly, also when nothing has arrived
    void tick(uint32_t nowMs);

    static const uint32_t ZERO_WAIT_MS = 4;       // for the rest of an old DOF frame
    static const uint32_t COMMAND_TIMEOUT_MS = 300;  // DOF itself gives up after 200
    static const uint32_t HANDSHAKE_GAP_MS = 10;  // DOF sends its handshake every 20 ms

  private:
    enum State : uint8_t { IDLE, ZERO, LEGACY, ARGS, DATA };

    LedProtocolHandler& _handler;
    State _state = IDLE;
    bool _handshaken = false;
    uint32_t _lastByteMs = 0;
    uint8_t _loneZeros = 0;

    uint16_t _ledsPerStrip = 0;
    uint8_t _command = 0;
    uint8_t _buffer[9];
    uint8_t _have = 0;
    uint8_t _need = 0;
    uint32_t _position = 0;
    uint32_t _itemsLeft = 0;   // LEDs ('R') or runs ('Q') still to come
    bool _failed = false;

    bool looksLikeHandshake(const uint8_t* data, size_t length, uint32_t nowMs);
    void feedByte(uint8_t b);
    void startCommand(uint8_t b);
    void runCommand();
    void item();
    void put(const uint8_t* rgb);
    void answer(bool ok);
    static bool legacySecondByte(uint8_t b);
};

#endif
