// Plays any show.bin through a receiver sketch's own loader and drawing code.
// Usage: play <file>. Standard input holds one line per prop: its ID, then show times.
// Standard output holds, for each prop, the strip length (0 for a refused file) and
// then every frame as packed colors.
#include <cstdio>
#include <sstream>
#include "desktop.h"
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

int main(int argc, char **argv) {
    if (argc != 2) return 2;
#ifdef _WIN32
    _setmode(_fileno(stdout), _O_BINARY);
#endif
    showPath = argv[1];
    const auto put = [](const std::vector<uint32_t> &words) { fwrite(words.data(), 4, words.size(), stdout); };
    std::string line;
    while (std::getline(std::cin, line)) {
        std::istringstream words(line);
        unsigned prop;
        uint32_t t;
        words >> prop;
        propID = prop;
        if (!loadShowFromFlash()) {
            put({0});
            continue;
        }
        isRGBW = myConfig.ledType == LED_SK6812_RGBW;
        put({numLeds});
        // Every position starts lit, so an address nobody writes is noticed.
        strip.rgb.assign(numLeds, 0xabcdef);
        while (words >> t) {
            currentShowTime = t;
            drawFrame();
            put(strip.rgb);
        }
    }
}
