// Host prototype for the L1 experiment. No Arduino dependencies or reference-show code.
#pragma once
#include <cmath>
#include <cstdint>

namespace layered {
enum Kind : uint8_t { Solid = 1, Pulse, Climb, Chase, Protect };
struct Header {
    uint32_t magic;
    uint16_t version, layers, leds;
    uint8_t cap, props;
    uint16_t stride, tag;
    uint32_t cues[4];
};
struct Layer {
    uint32_t start, end, fade, period, ramp;
    uint16_t offset, count, heights;
    uint8_t kind, reverse, low, high, trail, loss, band, colors;
    uint16_t reserved;
    uint32_t palette[5];

    bool valid(uint16_t leds) const {
        if (start >= end || fade > end - start || low > high || reverse > 1 || reserved ||
            !count || uint32_t(offset) + count > leds || heights > 4096 || colors > 5) return false;
        for (int i = 0; i < 5; ++i)
            if (palette[i] > 0xffffff || (i >= colors && palette[i])) return false;
        switch (kind) {
            case Solid: return colors == 1;
            case Pulse: return period && colors == (ramp ? 2 : 1);
            case Climb: return colors == 1 && period && heights > 1 && count > 1;
            case Chase: return colors && period && band;
            case Protect: return !colors && !fade;
            default: return false;
        }
    }
};
static_assert(sizeof(Header) == 32 && sizeof(Layer) == 56, "Unexpected L1 layout");

inline uint32_t mix(uint32_t a, uint32_t b, uint8_t weight) {
    uint32_t out = 0;
    for (int shift = 0; shift < 24; shift += 8) {
        uint32_t x = (a >> shift) & 255, y = (b >> shift) & 255;
        out |= ((x * (255 - weight) + y * weight) / 255) << shift;
    }
    return out;
}

inline uint8_t progress(uint32_t t, uint32_t length) {
    return t >= length ? 255 : uint64_t(t) * 255 / length;
}

inline uint32_t sample(const Layer &l, uint32_t t, uint16_t index) {
    uint32_t color = l.palette[0];
    if (l.kind == Solid) return color;
    if (l.kind == Pulse) {
        if (l.ramp) color = mix(color, l.palette[1], progress(t, l.ramp));
        float wave = 0.5f - 0.5f * cosf(6.2831853f * (t % l.period) / l.period);
        return mix(0, color, uint8_t(l.low + (l.high - l.low) * wave));
    }
    uint32_t pos = l.reverse ? l.count - 1 - index : index;
    uint32_t distance;
    if (l.kind == Climb) {
        // Runs of unequal density share a virtual height at their endpoints.
        uint32_t height = pos * (l.heights - 1) / (l.count - 1);
        uint32_t head = uint64_t(t % l.period) * l.heights / l.period;
        if (height > head) return mix(0, color, l.low);
        distance = head - height;
    } else {
        uint32_t step = t / l.period;
        distance = (step % l.count + l.count - pos) % l.count;
        color = l.palette[((uint64_t(step) + pos) / l.band) % l.colors];
    }
    int level = distance <= l.trail ? int(l.high) - int(distance) * l.loss : l.low;
    return mix(0, color, level < l.low ? l.low : level);
}

struct Player {
    Header header{};
    Layer layers[512];
    template<class Reader> bool load(Reader &f) {
        header = {};
        Header h;
        if (f.read(reinterpret_cast<uint8_t*>(&h), sizeof(h)) != sizeof(h) ||
            h.magic != 0x5049434f || h.version != 6 || h.tag != 0x314c || h.stride != sizeof(Layer) ||
            !h.layers || h.layers > 512 || !h.leds || h.leds > 4096 || !h.props || h.props > 20 ||
            f.size() != sizeof(h) + h.layers * sizeof(Layer)) return false;
        for (unsigned i = 0; i < h.layers; ++i) {
            auto &l = layers[i];
            if (f.read(reinterpret_cast<uint8_t*>(&l), sizeof(l)) != sizeof(l) || !l.valid(h.leds))
                return false;
        }
        header = h;
        return true;
    }

    // Source RGB only. Apply the profile cap once on the output device.
    uint32_t pixel(uint32_t ms, uint16_t address) const {
        uint32_t rgb = 0;
        for (unsigned i = 0; i < header.layers; ++i) {
            const auto &l = layers[i];
            if (ms < l.start || ms >= l.end || address < l.offset || address >= l.offset + l.count) continue;
            if (l.kind == Protect) return 0; // No later overlay can illuminate a protected pixel.
            uint32_t local = ms - l.start;
            uint32_t next = sample(l, local, address - l.offset);
            rgb = local < l.fade ? mix(rgb, next, progress(local, l.fade)) : next;
        }
        return rgb;
    }
};
} // namespace layered
