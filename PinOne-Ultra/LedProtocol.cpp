#include "LedProtocol.h"

bool LedProtocol::legacySecondByte(uint8_t b) {
  return (b >= 200 && b <= 208) || (b >= 250 && b <= 253);
}

void LedProtocol::answer(bool ok) {
  const uint8_t c = ok ? 'A' : 'N';
  _handler.reply(&c, 1);
}

// DOF connecting while a command of an earlier session was cut off half way: its handshake
// zeros would be taken as the missing LED data. They come one at a time with a pause
// before each, which LED data never does.
bool LedProtocol::looksLikeHandshake(const uint8_t* data, size_t length, uint32_t nowMs) {
  if (_state != IDLE && _state != ZERO && length == 1 && data[0] == 0 && nowMs - _lastByteMs >= HANDSHAKE_GAP_MS) {
    return ++_loneZeros >= 2;
  }
  _loneZeros = 0;
  return false;
}

void LedProtocol::feed(const uint8_t* data, size_t length, uint32_t nowMs) {
  if (length == 0) return;
  tick(nowMs);
  if (looksLikeHandshake(data, length, nowMs)) {
    _state = IDLE;
    _loneZeros = 0;
  }
  _lastByteMs = nowMs;
  for (size_t i = 0; i < length; i++) {
    feedByte(data[i]);
  }
}

void LedProtocol::tick(uint32_t nowMs) {
  const uint32_t idle = nowMs - _lastByteMs;
  if (_state == ZERO && idle >= ZERO_WAIT_MS) {
    _state = IDLE;
    _handshaken = true;
    answer(false);
  } else if (_state != IDLE && _state != ZERO && idle >= COMMAND_TIMEOUT_MS) {
    _state = IDLE;
  }
}

void LedProtocol::feedByte(uint8_t b) {
  switch (_state) {
    case IDLE:
      startCommand(b);
      break;

    case ZERO:
      if (b == 0) break;  // DOF also sends 3000 zeros to flush a command; one answer is enough
      if (legacySecondByte(b)) {
        _buffer[0] = 0;
        _buffer[1] = b;
        _have = 2;
        _state = LEGACY;
      } else {
        _state = IDLE;
        startCommand(b);
      }
      break;

    case LEGACY:
      _buffer[_have++] = b;
      if (_have == 9) {
        _state = IDLE;
        _handler.legacyFrame(_buffer);
      }
      break;

    case ARGS:
      _buffer[_have++] = b;
      if (_have == _need) runCommand();
      break;

    case DATA:
      _buffer[_have++] = b;
      if (_have == _need) {
        _have = 0;
        item();
      }
      break;
  }
}

void LedProtocol::startCommand(uint8_t b) {
  if (b == 0) {
    _state = ZERO;
    return;
  }
  if (!_handshaken) return;

  _command = b;
  _have = 0;
  _failed = false;
  switch (b) {
    case 'L': _need = 2; _state = ARGS; break;
    case 'Z': _need = 4; _state = ARGS; break;
    case 'R': _need = 4; _state = ARGS; break;
    case 'Q': _need = 6; _state = ARGS; break;
    case 'M': {
      const uint16_t leds = _handler.maxLedsPerStrip();
      const uint8_t reply[3] = {(uint8_t)(leds >> 8), (uint8_t)leds, 'A'};
      _handler.reply(reply, 3);
      break;
    }
    case 'C': answer(_handler.clear()); break;
    case 'O': answer(_handler.show()); break;
    case 'T': answer(_handler.test()); break;
    default: answer(false); break;
  }
}

void LedProtocol::runCommand() {
  const uint16_t first = ((uint16_t)_buffer[0] << 8) | _buffer[1];
  const uint16_t second = ((uint16_t)_buffer[2] << 8) | _buffer[3];
  _state = IDLE;
  switch (_command) {
    case 'L': {
      const bool ok = _handler.setLedsPerStrip(first);
      _ledsPerStrip = ok ? first : 0;
      answer(ok);
      break;
    }
    case 'Z':
      answer(_handler.setStripLength(_buffer[0], second));
      break;
    case 'R':
    case 'Q':
      _position = first;
      _itemsLeft = second;
      _have = 0;
      _need = _command == 'R' ? 3 : 4;
      if (_itemsLeft == 0) {
        answer(true);
      } else {
        _state = DATA;
      }
      break;
  }
}

// One LED of an 'R' command or one run of a 'Q' command is complete
void LedProtocol::item() {
  if (_command == 'R') {
    put(_buffer);
  } else {
    for (uint8_t n = _buffer[0]; n > 0; n--) put(_buffer + 1);
  }
  if (--_itemsLeft == 0) {
    _state = IDLE;
    answer(!_failed);
  }
}

void LedProtocol::put(const uint8_t* rgb) {
  // Always take in all the data, also when it can't be used, to stay in step with DOF
  if (_ledsPerStrip == 0 || _position / _ledsPerStrip > 255 ||
      !_handler.setLed(_position / _ledsPerStrip, _position % _ledsPerStrip, rgb)) {
    _failed = true;
  }
  _position++;
}
