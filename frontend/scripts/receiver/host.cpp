// Desktop adapters for the unmodified playback functions selected in study.ts.
// No board initialization, radio, device I/O or hardware brightness simulation.
#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstdlib>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <vector>
#include "Keyframes.h"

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

int main(int argc, char **argv) {
    using namespace Show2026;
    std::vector<std::vector<uint32_t>> first;
    for (propID = 1; propID <= TOTAL_PROPS; ++propID) {
        if (!loadShowFromFlash()) {
            std::cout << "rejected\n";
            return 0;
        }
        assert(numLeds == NUM_SEGMENTS && myConfig.brightnessCap == BRIGHTNESS);
        assert(myConfig.ledType == LED_WS2812B && !isRGBW);
        strip.rgb.assign(numLeds, 0);
        for (int j = 1; j < argc; j++) {
            currentShowTime = std::stoul(argv[j]);
            checkSchedule();
            renderFrame();
            if (propID == 1) first.push_back(strip.rgb);
            else assert(first.at(j - 1) == strip.rgb);
        }
    }
    std::cout << "accepted\n";
    for (int j = 1; j < argc; j++) {
        uint32_t t = std::stoul(argv[j]);
        // Source level and the largest RGB channel are different for purple.
        // Use the historical motion clock to locate the head before blending.
        const Scene &scene = SCENES[sceneIndex(t)];
        const bool moving = scene.mode == BUILD || scene.mode == DRIVE || scene.mode == FAST_DRIVE;
        std::cout << (moving ? 1 + EDGE_START + ((t - scene.startMs) / scene.stepMs) % EDGE_COUNT : 0) << ' ';
        for (auto rgb : first.at(j - 1)) std::cout << rgb << ' ';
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
