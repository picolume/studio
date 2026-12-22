// Desktop adapters for the unmodified playback functions selected in host.ts.
// No board initialization, radio, device I/O or hardware brightness simulation.
#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstdlib>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <string>
#include <vector>
#include "Keyframes.h"
#include "layers.h"

using std::min;
using std::max;
using std::abs;
#define DEBUG_PRINT(...)
#define DEBUG_PRINTLN(...)
#define F(x) x
struct {
    template<class T> void print(T) {}
    template<class T> void println(T) {}
} Serial;

struct File {
    std::ifstream in{"sample.bin", std::ios::binary};
    explicit operator bool() const { return bool(in); }
    void close() { in.close(); }
    bool seek(size_t pos) { return bool(in.seekg(pos)); }
    size_t size() {
        auto pos = in.tellg();
        auto bytes = in.seekg(0, std::ios::end).tellg();
        in.seekg(pos);
        return bytes;
    }
    size_t read(uint8_t *dest, size_t n) {
        in.read(reinterpret_cast<char *>(dest), n);
        return in.gcount();
    }
};
struct {
    File open(const char *, const char *) { return File{}; }
} FatFS;

struct {
    std::vector<uint32_t> rgb;
    void setPixelColor(size_t i, uint32_t color) { rgb.at(i) = color; }
    void fill(uint32_t color, size_t offset, size_t count) {
        for (size_t i = 0; i < count; i++) setPixelColor(offset + i, color);
    }
    void clear() { fill(0, 0, rgb.size()); }
    void show() {}
    uint32_t Color(uint8_t r, uint8_t g, uint8_t b, uint8_t w = 0) {
        assert(w == 0);
        return (r << 16) | (g << 8) | b;
    }
    uint32_t ColorHSV(int) { std::abort(); }
    uint32_t gamma32(uint32_t) { std::abort(); }
} strip;

uint32_t millis();
void renderRange();
uint32_t makeColor(uint8_t, uint8_t, uint8_t);
uint32_t makeColorFromPacked(uint32_t);
#include "receiver.inc"
#include "historical.inc"
uint32_t millis() { return currentShowTime; }

// Dispatch by header, never by trying a second decoder after a failed load.
// The released v5 scheduler stays intact. Cue jumps are simulated show times.
struct Candidate {
    layered::Player player;
    uint32_t cues[4];
    bool legacy;

    bool load() {
        File f;
        ShowHeader h;
        if (f.read(reinterpret_cast<uint8_t*>(&h), sizeof(h)) != sizeof(h) ||
            h.magic != 0x5049434f || !f.seek(0)) return false;
        legacy = h.version == 5;
        if (legacy) {
            if (!loadShowFromFlash()) return false;
            std::fill_n(cues, 4, UINT32_MAX);
            size_t end = sizeof(h) + SHOW_TOTAL_PROPS * sizeof(PropConfig) +
                h.eventCount * sizeof(ShowEvent) + h.keyCount * sizeof(LightKey);
            if (f.size() == end) return true;
            uint8_t trailer[32];
            if (f.size() != end + sizeof(trailer) || !f.seek(end) ||
                f.read(trailer, sizeof(trailer)) != sizeof(trailer) ||
                memcmp(trailer, "CUE1\1\0\4\0", 8)) return false;
            memcpy(cues, trailer + 8, sizeof(cues));
            return true;
        }
        if (h.version != 6 || !player.load(f) || propID > player.header.props) return false;
        numLeds = player.header.leds;
        myConfig.brightnessCap = player.header.cap;
        memcpy(cues, player.header.cues, sizeof(cues));
        return true;
    }

    void render(uint32_t t) const {
        if (legacy) {
            currentShowTime = t;
            checkSchedule();
            renderFrame();
        } else {
            for (uint16_t i = 0; i < numLeds; ++i) strip.setPixelColor(i, player.pixel(t, i));
        }
    }
};

#ifdef BOARD_TRIAL
// The sketch meant for a board chooses the player itself, in its own loader.
struct Trial {
    uint32_t cues[4]{};
    bool legacy = false;
    bool load() { return loadShowFromFlash(); }
    void render(uint32_t t) const {
        currentShowTime = t;
        drawShow();
    }
};
static Trial candidate;
#else
static Candidate candidate;
#endif

int main(int argc, char **argv) {
    using namespace Show2026;
    const bool trial = argc > 1 && std::string(argv[1]) == "--candidate";
    const int begin = trial ? 2 : 1;
    std::vector<std::vector<uint32_t>> first;
    std::vector<uint32_t> times;
    for (propID = 1; propID <= TOTAL_PROPS; ++propID) {
        if (!(trial ? candidate.load() : loadShowFromFlash())) {
            std::cout << "rejected\n";
            return 0;
        }
        assert(numLeds == NUM_SEGMENTS && myConfig.brightnessCap == BRIGHTNESS);
        assert(myConfig.ledType == LED_WS2812B && !isRGBW);
        strip.rgb.assign(numLeds, 0);
        size_t frame = 0;
        for (int j = begin; j < argc; j++) {
            std::string arg = argv[j];
            if (trial && arg == "sweep") {
                for (uint32_t t = 275000; t <= 338000; t += 20) {
                    candidate.render(t);
                    for (int i = 0; i < numLeds; i++) {
                        auto c = renderPixel(t, i);
                        if (strip.rgb[i] != strip.Color(c.r, c.g, c.b)) {
                            std::cerr << "Mismatch at " << t << " ms, address " << i + 1 << '\n';
                            return 1;
                        }
                    }
                }
                continue;
            }
            uint32_t t;
            if (trial && arg.size() == 1 && arg[0] >= 'A' && arg[0] <= 'D') {
                t = candidate.cues[arg[0]-'A'];
                assert(!candidate.legacy || t != UINT32_MAX); // Only v5 has a missing cue sentinel.
            } else t = std::stoul(arg);
            if (trial) candidate.render(t);
            else {
                currentShowTime = t;
                checkSchedule();
                renderFrame();
            }
            if (propID == 1) {
                first.push_back(strip.rgb);
                times.push_back(t);
            } else assert(first.at(frame) == strip.rgb);
            ++frame;
        }
    }
    std::cout << "accepted\n";
    for (size_t j = 0; j < times.size(); j++) {
        uint32_t t = times[j];
        // Source level and the largest RGB channel are different for purple.
        // Use the historical motion clock to locate the head before blending.
        const Scene &scene = SCENES[sceneIndex(t)];
        const bool moving = scene.mode == BUILD || scene.mode == DRIVE || scene.mode == FAST_DRIVE;
        std::cout << (moving ? 1 + EDGE_START + ((t - scene.startMs) / scene.stepMs) % EDGE_COUNT : 0) << ' ';
        for (auto rgb : first.at(j)) std::cout << rgb << ' ';
        // Separate the unblended incoming head from the final historical mix.
        for (int raw = 0; raw <= 1; raw++) {
            for (int i = 0; i < NUM_SEGMENTS; i++) {
                auto c = raw ? scenePixel(scene, t, i) : renderPixel(t, i);
                std::cout << strip.Color(c.r, c.g, c.b) << ' ';
            }
        }
        std::cout << '\n';
    }
}
