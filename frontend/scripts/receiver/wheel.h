// Stands in for the strip library's color wheel. The desktop and Pico builds share it, so
// their pictures can be compared. The real one only runs on the board.
#pragma once
#include <stdint.h>

inline uint32_t wheelHue(uint16_t hue) {
    const uint32_t at = hue * 1530UL >> 16, ramp = at % 255;
    const auto rgb = [](uint32_t r, uint32_t g, uint32_t b) { return r << 16 | g << 8 | b; };
    switch (at / 255) {
    case 0: return rgb(255, ramp, 0);
    case 1: return rgb(255 - ramp, 255, 0);
    case 2: return rgb(0, 255, ramp);
    case 3: return rgb(0, 255 - ramp, 255);
    case 4: return rgb(ramp, 0, 255);
    default: return rgb(255, 0, 255 - ramp);
    }
}
inline uint32_t wheelGamma(uint32_t c) {
    const auto g = [](uint32_t v) { return v * v / 255; };
    return g((c >> 16) & 255) << 16 | g((c >> 8) & 255) << 8 | g(c & 255);
}
