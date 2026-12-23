// Runs the remote's loop() and the part of the receiver's loop() that follows it.
// Buttons, radio and displays are replaced. The two sketches are unmodified.
#include <cstdint>
#include <cstdlib>
#include <cstdio>
#include <cstring>
#include <iostream>
#include <string>
#include <vector>
#include "OneButton.h"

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
static uint32_t micros() { return millis() * 1000; }
static void noteFrame(uint32_t) {}
static void drawShow() { lit = true; stripIsOff = false; lastRenderedEffectType = 1; }
#include "follower.inc"
}

// ------------------------------------------------ a remote with one button

static void expect(bool ok, const char *what) {
    if (ok) return;
    printf("one button: %s. Remote at %u ms, %s, cue %d. Prop at %u ms, %s\n", what, remote::masterTime,
           remote::isPlaying ? "playing" : "stopped", remote::activeCue, prop::currentShowTime, prop::lit ? "lit" : "dark");
    exit(1);
}
// Loops take as long as they do on the remote, where the display and the radio hold them up.
static void run(long ms, int pin = -1) {
    static int busy = 0;
    lowPin = pin;
    for (long end = clockNow + ms; (long)clockNow < end;) {
        remote::loop();
        prop::follow();
        clockNow += (++busy % 9 == 0 ? 48 : 3);
    }
    lowPin = -1;
}
static void tap(int pin = 6, long ms = 90) { run(ms, pin); }
// A press can go unseen for one display update, about 50 ms. So can the end of each step here.
static bool at(uint32_t want) {
    return remote::isPlaying && remote::masterTime + 60 >= want && remote::masterTime < want + 260;
}
// Straight after installing, before a show is loaded, the remote cannot know how many buttons it has.
static void newRemote() {
    remote::radioInitialized = true;
    clockNow = 5000;
    remote::lastLoopTime = prop::lastLocalMillis = clockNow;
    run(1000);
    expect(!strcmp(remote::lcd.text[0], "STOPPED  no cues"), "the display should say that there are no cues");
    tap();
    run(500);
    expect(at(590) && prop::lit, "a new remote should play when its only button is pressed");
    run(2000);
    run(1700, 6);
    expect(!remote::isPlaying, "a new remote should stop when its button is held");
    run(300);
    expect(!prop::lit, "the prop should go dark");
    tap(15);
    run(300);
    expect(at(390), "Play should still work on a new remote with six buttons");
    tap(3);
    expect(!remote::isPlaying, "Stop should still work on a new remote with six buttons");
    run(1000);
}
static int oneButton() {
    newRemote();
    remote::cuesLoaded = true;
    remote::cuesConfigured = 4;
    const uint32_t cues[] = {0, 198000, 310000, 474000};
    for (int i = 0; i < 4; i++) remote::cueTimes[i] = cues[i];
    prop::showEndTime = 0;
    remote::radioInitialized = remote::oneButton = true;
    run(1000);
    expect(!remote::isPlaying && !prop::lit, "it should wait for a press");
    tap(6, 4);
    run(300);
    expect(!remote::isPlaying, "a spark should not start the show");
    tap();
    expect(at(90), "a press should start the show");
    run(300);
    expect(prop::lit && prop::currentShowTime + 160 > remote::masterTime, "the prop should follow");
    run(60000);
    tap();
    run(700);
    expect(at(61180), "a press far from a cue should do nothing");
    run(130000); // 3:11, seven seconds early
    expect(!strcmp(remote::lcd.text[1] + 9, "press B"), "the display should offer cue B");
    tap();
    expect(at(198090) && remote::activeCue == 2, "an early press should move to the cue");
    run(3000);
    tap();
    expect(at(201180), "a cue should work once");
    expect(!strcmp(remote::lcd.text[1] + 9, "next  C"), "the display should name the next cue");
    run(116000); // 5:17, seven seconds late
    tap();
    expect(at(310090) && remote::activeCue == 3, "a late press should move back to the cue");
    run(20000);
    tap(); run(150); tap();
    expect(at(474090) && remote::activeCue == 4, "two presses should move to the next cue");
    run(20000);
    tap(); run(150); tap();
    expect(at(494420), "nothing follows the last cue");
    run(1700, 6);
    expect(!remote::isPlaying && remote::masterTime == 0, "holding should stop");
    run(3000, 6);
    expect(!remote::isPlaying, "holding on should not start it again");
    run(300);
    expect(!prop::lit, "the prop should go dark");
    run(4000, 6);
    expect(at(4000), "holding the press that starts the show should not stop it");
    run(300);
    tap(7); // a separate Off button
    expect(!remote::isPlaying, "Off should stop");
    run(300);
    tap(); run(100); tap(); run(100); tap();
    expect(at(470), "hurried presses should only start the show");
    run(700);
    tap(); run(150); tap(); run(150); tap();
    expect(at(310090), "three quick presses should skip two cues");
    run(500);
    tap(3);
    expect(!remote::isPlaying, "the button on the board should stop");
    for (auto &c : remote::cueTimes) c = CUE_UNUSED;
    run(300);
    tap();
    run(700);
    tap(); run(150); tap();
    expect(at(1180), "a show without cues should just play");
    for (int bounce = 0; bounce < 5; bounce++) { run(1, 6); run(1); }
    run(1700, 6);
    expect(!remote::isPlaying, "a bouncing press should still stop");
    puts("one button: start, line up, skip and stop work in the remote and the prop");
    return 0;
}

// cues[4] end from lead deafFrom deafTo presses (at pin)... samples...
int main(int argc, char **) {
    if (argc > 1) return oneButton();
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
        remote::cuesLoaded = remote::radioInitialized = true;
        remote::cuesConfigured = 4;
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
