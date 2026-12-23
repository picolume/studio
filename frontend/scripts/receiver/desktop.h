// Desktop adapters for the unmodified playback functions selected in host.ts.
// No board initialization, radio, device I/O or hardware brightness simulation.
#pragma once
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
#include "wheel.h"
#ifdef CURRENT
#include "LayeredShow.h"
#endif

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

static const char *showPath = "sample.bin";
struct File {
    std::ifstream in{showPath, std::ios::binary};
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
        return (uint32_t(w) << 24) | (r << 16) | (g << 8) | b;
    }
    uint32_t ColorHSV(uint16_t hue) { return wheelHue(hue); }
    uint32_t gamma32(uint32_t c) { return wheelGamma(c); }
} strip;


uint32_t millis();
void renderRange();
void selectKeys(const LightKey *, uint8_t, float);
uint32_t makeColor(uint8_t, uint8_t, uint8_t);
uint32_t makeColorFromPacked(uint32_t);
#include "receiver.inc"
uint32_t millis() { return currentShowTime; }
inline void drawFrame() {
#ifdef CURRENT
    drawShow();
#else
    checkSchedule();
    renderFrame();
#endif
}
