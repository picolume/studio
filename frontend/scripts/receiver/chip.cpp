// Runs in the simulator. It loads one show and draws each requested frame between two
// markers that the simulator counts cycles from.
#include "chip.h"

extern "C" {
extern uint32_t __bss_start[], __bss_end[], __heap_start[];
extern void (*__init_array_start[])(), (*__init_array_end[])();
static char *heap = (char *)__heap_start;
// The board has a little over 200 KB for this, the radio, the display and the strip.
// One show is loaded, so nothing has to be given back.
void *malloc(size_t n) {
    char *at = heap;
    n = (n + 7) & ~7u;
    if (n > size_t((char *)__heap_start + 160 * 1024 - heap)) return nullptr;
    heap += n;
    return at;
}
void free(void *) {}
void abort() { asm volatile("bkpt 9"); while (true); }
void __assert_func(const char *, int, const char *, const char *) { abort(); }

__attribute__((naked, used, section(".entry"))) void _start() { asm volatile("bl go\n b ."); }
__attribute__((used)) void go() {
    for (auto f = __init_array_start; f != __init_array_end; f++) (*f)();
    // Prop, number of times, times. The answer is the strip length, then what the strip holds.
    const uint32_t *ask = (const uint32_t *)0x31000000;
    uint32_t *answer = (uint32_t *)0x32000000;
    propID = ask[0];
    asm volatile("bkpt 1");
    const bool loaded = loadShowFromFlash();
    asm volatile("bkpt 2");
    *answer++ = loaded ? numLeds : 0;
    if (loaded) {
        strip.numLEDs = numLeds;
        for (uint32_t i = 0; i < ask[1]; i++) {
            currentShowTime = ask[2 + i];
            asm volatile("bkpt 1");
            drawShow();
            asm volatile("bkpt 2");
            for (int k = 0; k < numLeds; k++) {
                const uint8_t *p = strip.pixels + 3 * k;
                *answer++ = Strip::Color(p[1], p[0], p[2]);
            }
        }
    }
    asm volatile("bkpt 0");
}
}
