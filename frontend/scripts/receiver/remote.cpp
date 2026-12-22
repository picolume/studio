// Runs the remote's loop() and the part of the receiver's loop() that follows it.
// Buttons, radio and displays are replaced. The two sketches are unmodified.
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <iostream>
#include <string>
#include <vector>

typedef uint8_t byte;
#define F(x) x
#define DEBUG_PRINTLN(...)
#define HIGH 1
#define LOW 0
#define LED_BUILTIN 25

static unsigned long clockNow = 0;
static unsigned long millis() { return clockNow; }
static int lowPin = -1;
static int digitalRead(int pin) { return pin == lowPin ? LOW : HIGH; }
static void digitalWrite(int, int) {}
static std::vector<uint8_t> air;

struct Lcd {
    char text[2][17];
    int row = 0, col = 0;
    Lcd() { for (auto &t : text) { memset(t, ' ', 16); t[16] = 0; } }
    void setCursor(int c, int r) { col = c; row = r; }
    void print(const char *s) { while (*s) print(*s++); }
    void print(char c) { if (col < 16) text[row][col++] = c; }
    void print(unsigned long v) { print(std::to_string(v).c_str()); }
};
struct Sender {
    void send(const uint8_t *p, size_t n) { air.assign(p, p + n); }
    void waitPacketSent() {}
};

namespace remote {
static Lcd lcd;
static Sender driver;
#include "remote.inc"
}

namespace prop {
static bool inRange = true, lit = false;
static struct {
    bool available() { return inRange && !air.empty(); }
    bool recv(uint8_t *buf, uint8_t *len) { memcpy(buf, air.data(), *len); air.clear(); return true; }
    int lastRssi() { return 0; }
} driver;
static struct { void clear() { lit = false; } void show() {} } strip;
static const int CMD_OFF = 0;
static int lastRenderedEffectType = 0, lastRSSI = 0;
static bool stripIsOff = true, frameDirty = false, isShowPlaying = false, packetReceivedThisFrame = false;
static uint32_t currentShowTime = 0, showEndTime = 0;
static unsigned long lastPacketTime = 0, lastLocalMillis = 0;
static void checkSchedule() {}
static void renderFrame() { lit = true; stripIsOff = false; lastRenderedEffectType = 1; }
#include "follower.inc"
}

// cues[4] end from lead deafFrom deafTo presses (at pin)... samples...
int main() {
    long long cues[4], end, from, lead, deafFrom, deafTo;
    int presses, samples;
    while (std::cin >> cues[0] >> cues[1] >> cues[2] >> cues[3] >> end >> from >> lead >> deafFrom >> deafTo >> presses) {
        std::vector<std::pair<long long, int>> press(presses);
        for (auto &p : press) std::cin >> p.first >> p.second;
        std::cin >> samples;
        std::vector<long long> at(samples);
        for (auto &t : at) std::cin >> t;
        for (int i = 0; i < 4; i++) remote::cueTimes[i] = cues[i] < 0 ? CUE_UNUSED : (uint32_t)cues[i];
        prop::showEndTime = end;
        remote::radioInitialized = true;
        // Begin mid-show, as if Play had been pressed earlier.
        const unsigned long base = clockNow += 1000;
        remote::isPlaying = true;
        remote::activeCue = 0;
        remote::masterTime = from + lead;
        remote::lastLoopTime = clockNow;
        remote::debounceTime = clockNow - 1000;
        remote::lastTxTime = clockNow - 1000;
        prop::lastLocalMillis = clockNow;
        size_t next = 0;
        for (long long t = from; next < at.size(); t++) {
            clockNow = base + (t - from);
            lowPin = -1;
            for (auto &p : press) if (t >= p.first && t < p.first + 40) lowPin = p.second;
            prop::inRange = !(t >= deafFrom && t < deafTo);
            if (!prop::inRange) air.clear();
            remote::loop();
            if (!prop::inRange) air.clear();
            prop::follow();
            if (t == at[next]) {
                printf("%u|%d|%s|%s|%u|%d\n", remote::masterTime, remote::isPlaying, remote::lcd.text[0],
                       remote::lcd.text[1], prop::currentShowTime, prop::lit);
                next++;
            }
        }
    }
}
