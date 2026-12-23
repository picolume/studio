// Compares a receiver sketch with the 2026 program, light by light.
#include "desktop.h"
#include "historical.inc"

int main(int argc, char **argv) {
    using namespace Show2026;
    std::vector<std::vector<uint32_t>> first;
    std::vector<uint32_t> times;
    for (propID = 1; propID <= TOTAL_PROPS; ++propID) {
        if (!loadShowFromFlash()) {
            std::cout << "rejected\n";
            return 0;
        }
        assert(numLeds == NUM_SEGMENTS && myConfig.brightnessCap == BRIGHTNESS);
        assert(myConfig.ledType == LED_WS2812B && !isRGBW);
        strip.rgb.assign(numLeds, 0);
        size_t frame = 0;
        for (int j = 1; j < argc; j++) {
            std::string arg = argv[j];
            const uint32_t t = std::stoul(arg);
            currentShowTime = t;
            drawFrame();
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
