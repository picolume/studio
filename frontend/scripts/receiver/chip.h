// The board side of the playback code for timing.ts. Everything the sketch draws with is
// the sketch's own. Files, the strip buffer and the clock are the smallest stand-ins.
#pragma once
#include <algorithm>
#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include "Keyframes.h"
#include "LayeredShow.h"
#include "wheel.h"

using std::max;
using std::min;
#define DEBUG_PRINT(...)
#define DEBUG_PRINTLN(...)
#define F(x) x
struct {
    template <class T> void print(T) {}
    template <class T> void println(T) {}
} Serial;

// The simulator puts the file here, after its length.
static const uint32_t &showBytes = *(const uint32_t *)0x30000000;
static const uint8_t *const showData = (const uint8_t *)0x30000004;
struct File {
    uint32_t at = 0;
    explicit operator bool() const { return true; }
    void close() {}
    bool seek(size_t pos) { at = pos; return pos <= showBytes; }
    size_t size() { return showBytes; }
    size_t read(uint8_t *dest, size_t n) {
        n = min(n, (size_t)(showBytes - at));
        memcpy(dest, showData + at, n);
        at += n;
        return n;
    }
};
struct {
    File open(const char *, const char *) { return File{}; }
} FatFS;

// Stores a color the way that the strip library does.
struct Strip {
    uint8_t pixels[4096 * 3];
    uint16_t numLEDs = 0;
    uint8_t brightness = 201, rOffset = 1, gOffset = 0, bOffset = 2;
    __attribute__((noinline)) void setPixelColor(uint16_t n, uint32_t c) {
        if (n >= numLEDs) return;
        uint8_t r = c >> 16, g = c >> 8, b = c;
        if (brightness) {
            r = (r * brightness) >> 8;
            g = (g * brightness) >> 8;
            b = (b * brightness) >> 8;
        }
        uint8_t *p = &pixels[n * 3];
        p[rOffset] = r;
        p[gOffset] = g;
        p[bOffset] = b;
    }
    __attribute__((noinline)) void fill(uint32_t c, uint16_t first, uint16_t count) {
        for (uint16_t i = 0; i < count; i++) setPixelColor(first + i, c);
    }
    void clear() { memset(pixels, 0, numLEDs * 3); }
    void show() {}
    static uint32_t Color(uint8_t r, uint8_t g, uint8_t b, uint8_t w = 0) {
        return ((uint32_t)w << 24) | ((uint32_t)r << 16) | ((uint32_t)g << 8) | b;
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
