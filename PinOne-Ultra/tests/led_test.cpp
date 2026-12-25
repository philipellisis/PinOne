// Tests of the addressable LED code that doesn't need the board: the serial protocol, driven
// with what DOF's controllers send, and the encoder for the LCD peripheral.
// Run with tests\run.cmd (Visual Studio), or:
//   g++ -std=c++17 -I.. led_test.cpp ../LedProtocol.cpp -o led_test && ./led_test
#include <cstdio>
#include <cstdlib>
#include <map>
#include <string>
#include <vector>
#include "LedEncoder.h"
#include "LedProtocol.h"

typedef std::vector<uint8_t> Bytes;
static int checks = 0, failures = 0;
#define CHECK(x) do { checks++; if (!(x)) { failures++; printf("FAILED %s:%d  %s\n", __func__, __LINE__, #x); } } while (0)

struct Board : LedProtocolHandler {
  uint16_t leds = 0;
  std::map<int, uint16_t> lengths;
  std::vector<Bytes> strips = std::vector<Bytes>(10);
  std::string replies;
  std::vector<Bytes> legacy;
  int shows = 0;
  bool showWorks = true;

  uint16_t maxLedsPerStrip() override { return 600; }
  bool setLedsPerStrip(uint16_t n) override {
    if (n == 0 || n > 600) return false;
    leds = n;
    for (auto& s : strips) s.assign(n * 3, 0xEE);
    return true;
  }
  bool setStripLength(uint8_t s, uint16_t n) override { if (s >= 10) return false; lengths[s] = n; return true; }
  bool setLed(uint8_t s, uint16_t i, const uint8_t* rgb) override {
    if (s >= 10 || i >= leds) return false;
    for (int c = 0; c < 3; c++) strips[s][i * 3 + c] = rgb[c];
    return true;
  }
  bool clear() override { for (auto& s : strips) s.assign(leds * 3, 0); return true; }
  bool show() override { shows++; return showWorks; }
  bool test() override { return true; }
  void reply(const uint8_t* d, size_t n) override { replies.append((const char*)d, n); }
  void legacyFrame(const uint8_t* f) override { legacy.emplace_back(f, f + 9); }
};

// The PC side: sends like DOF's TeensyStripController / WemosD1MPStripController
struct Dof {
  Board board;
  LedProtocol protocol{board};
  uint32_t now = 1000;
  size_t chunk = 64;  // the COM port delivers data in pieces

  void wait(uint32_t ms) { while (ms--) protocol.tick(++now); }
  void write(const Bytes& b) {
    for (size_t i = 0; i < b.size(); i += chunk) {
      protocol.feed(b.data() + i, b.size() - i < chunk ? b.size() - i : chunk, now);
      if (i % 512 == 0) wait(1);
    }
  }
  std::string take() { std::string r; r.swap(board.replies); return r; }

  // Returns whether the controller got into command mode, as ConnectToController() decides it
  bool handshake() {
    wait(50);
    take();
    for (int attempt = 0; attempt < 20; attempt++) {
      write({0});
      wait(20);
      std::string r = take();
      if (!r.empty()) {
        if (r[0] == 'A' || r[0] == 'N') { CHECK(r.size() == 1); return true; }
        write(Bytes(3000, 0));
        wait(50);
        take();
      }
    }
    return false;
  }
  void connect(uint16_t perStrip, const std::vector<uint16_t>& lengths) {
    CHECK(handshake());
    write({'M'});
    CHECK(take() == std::string("\x02\x58" "A", 3));
    write({'L', (uint8_t)(perStrip >> 8), (uint8_t)perStrip});
    CHECK(take() == "A");
    for (size_t s = 0; s < lengths.size(); s++) {
      if (!lengths[s]) continue;
      write({'Z', (uint8_t)s, 9, (uint8_t)(lengths[s] >> 8), (uint8_t)lengths[s]});
      CHECK(take() == "A");
      CHECK(board.lengths[(int)s] == lengths[s]);
    }
    write({'C'});
    CHECK(take() == "A");
    write({'O'});
    CHECK(take() == "A");
  }
  Bytes raw(uint16_t position, const Bytes& colors) {
    const size_t n = colors.size() / 3;
    Bytes b = {'R', (uint8_t)(position >> 8), (uint8_t)position, (uint8_t)(n >> 8), (uint8_t)n};
    b.insert(b.end(), colors.begin(), colors.end());
    return b;
  }
  // WemosD1MPStripController.SendLedstripData with UseCompression
  Bytes compressed(uint16_t position, const Bytes& colors) {
    Bytes runs;
    for (size_t i = 0; i < colors.size();) {
      size_t n = 1;
      while (i + n * 3 < colors.size() && n < 254 && std::equal(&colors[i], &colors[i] + 3, &colors[i + n * 3])) n++;
      runs.insert(runs.end(), {(uint8_t)n, colors[i], colors[i + 1], colors[i + 2]});
      i += n * 3;
    }
    if (runs.size() >= colors.size()) return raw(position, colors);
    const size_t n = runs.size() / 4, leds = colors.size() / 3;
    Bytes b = {'Q', (uint8_t)(position >> 8), (uint8_t)position, (uint8_t)(n >> 8), (uint8_t)n, (uint8_t)(leds >> 8), (uint8_t)leds};
    b.insert(b.end(), runs.begin(), runs.end());
    return b;
  }
};

static Bytes randomColors(size_t leds, bool runs) {
  Bytes c;
  while (c.size() < leds * 3) {
    uint8_t rgb[3] = {(uint8_t)rand(), (uint8_t)rand(), (uint8_t)rand()};
    for (int n = runs ? 1 + rand() % 300 : 1; n > 0 && c.size() < leds * 3; n--) c.insert(c.end(), rgb, rgb + 3);
  }
  return c;
}

static void session() {
  const std::vector<uint16_t> lengths = {144, 0, 600, 1, 256, 0, 0, 0, 60, 300};
  for (size_t chunk : {1, 7, 64, 512, 5000}) {
    for (bool compress : {false, true}) {
      Dof dof;
      dof.chunk = chunk;
      dof.connect(600, lengths);
      for (int frame = 0; frame < 6; frame++) {
        for (size_t s = 0; s < lengths.size(); s++) {
          if (!lengths[s]) continue;
          Bytes colors = frame == 5 ? Bytes(lengths[s] * 3, 0) : randomColors(lengths[s], frame % 2 == 0);
          dof.write(compress ? dof.compressed(s * 600, colors) : dof.raw(s * 600, colors));
          CHECK(dof.take() == "A");
          CHECK(std::equal(colors.begin(), colors.end(), dof.board.strips[s].begin()));
        }
        dof.write({'O'});
        CHECK(dof.take() == "A");
      }
      CHECK(dof.board.shows == 7);
      CHECK(dof.board.legacy.empty());
    }
  }
}

static void reconnectAfterCutOffCommand() {
  // DOF was killed in the middle of a strip, and is started again right away or later
  for (uint32_t pause : {0, 5, 100, 5000}) {
    Dof dof;
    dof.connect(300, {300});
    Bytes half = dof.raw(0, randomColors(300, false));
    half.resize(200);
    dof.write(half);
    dof.wait(pause);
    dof.connect(300, {300});
    Bytes colors = randomColors(300, false);
    dof.write(dof.raw(0, colors));
    CHECK(dof.take() == "A");
    CHECK(dof.board.strips[0] == colors);
  }
}

static void errors() {
  Dof dof;
  dof.connect(100, {100});
  dof.write(dof.raw(950, randomColors(100, false)));  // runs past the last strip
  CHECK(dof.take() == "N");
  dof.write({'L', 0x10, 0});
  CHECK(dof.take() == "N");
  dof.write({'x'});
  CHECK(dof.take() == "N");
  dof.board.showWorks = false;
  dof.write({'O'});
  CHECK(dof.take() == "N");
}

static void legacyDof() {
  Dof dof;
  // Never answered or mistaken for LED commands, whatever the values are
  Bytes stream;
  std::vector<Bytes> sent;
  for (int i = 0; i < 500; i++) {
    Bytes f = {0, (uint8_t)(200 + i % 9)};
    for (int n = 0; n < 7; n++) f.push_back("MLRQCOT\0\xC8"[rand() % 9]);
    sent.push_back(f);
    stream.insert(stream.end(), f.begin(), f.end());
  }
  dof.chunk = 9;
  dof.write(stream);
  CHECK(dof.board.legacy == sent);
  dof.write({0, 251, 0, 0, 0, 0, 0, 0, 0});  // connect
  CHECK(dof.board.legacy.back()[1] == 251);
  dof.wait(1000);
  CHECK(dof.take().empty());
  dof.write({'M', 'T', 'O', 'L', 1, 1});  // no handshake yet
  CHECK(dof.take().empty() && dof.board.shows == 0);

  // and they still work next to a strip session
  dof.connect(10, {10});
  const size_t before = dof.board.legacy.size();
  dof.write({0, 200, 1, 2, 3, 4, 5, 6, 7});
  CHECK(dof.board.legacy.size() == before + 1);
  dof.write({'O'});
  CHECK(dof.take() == "A");
}

// Reads the encoded words back the way an LED strip does
template <typename Word>
static void encoder(uint8_t strips) {
  const uint16_t stride = 20;
  uint16_t lengths[16];
  uint16_t leds = 0;
  for (uint8_t s = 0; s < strips; s++) {
    lengths[s] = s == 1 ? 0 : 1 + rand() % stride;
    if (lengths[s] > leds) leds = lengths[s];
  }
  Bytes colors = randomColors((size_t)strips * stride, false);
  std::vector<Word> out(ledWords(leds) + 1, (Word)0xA5A5);
  ledEncode<Word>(colors.data(), stride, lengths, strips, leds, out.data());
  CHECK(out.back() == (Word)0xA5A5);  // not written past the end
  for (uint8_t s = 0; s < sizeof(Word) * 8; s++) {
    Bytes decoded;
    int bit = 0, value = 0;
    bool valid = true;
    for (size_t i = 0; i + 1 < out.size();) {
      if (!((out[i] >> s) & 1)) { i++; continue; }
      int high = 0;
      while ((out[i] >> s) & 1) { high++; i++; }
      if (high > 2) valid = false;
      value = value << 1 | (high == 2);
      if (++bit == 8) { decoded.push_back((uint8_t)value); bit = value = 0; }
    }
    const size_t n = s < strips ? lengths[s] * 3 : 0;
    CHECK(valid && bit == 0 && decoded.size() == n);
    if (decoded.size() == n && n) CHECK(std::equal(decoded.begin(), decoded.end(), colors.begin() + (size_t)s * stride * 3));
  }
}

int main() {
  srand(1);
  session();
  reconnectAfterCutOffCommand();
  errors();
  legacyDof();
  for (int i = 0; i < 20; i++) {
    for (uint8_t strips = 1; strips <= 8; strips++) encoder<uint8_t>(strips);
    for (uint8_t strips = 9; strips <= 10; strips++) encoder<uint16_t>(strips);
  }
  printf("%d checks, %d failed\n", checks, failures);
  return failures ? 1 : 0;
}
