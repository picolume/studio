// A small ARMv6-M simulator with the published Cortex-M0+ cycle counts, enough for the
// code in chip.cpp. Memory outside the board's own is an error, which also makes this a
// check for reads and writes past the end of a list.
// Usage: cpu <elf> <show.bin> <prop> <times...>. The answer goes to standard output.
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <iterator>
#include <map>
#include <string>
#include <vector>
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif
typedef uint32_t u32;

struct Region { u32 base; std::vector<uint8_t> data; bool write; };
static Region regions[] = {{0x10000000, {}, false}, {0x20000000, {}, true}, {0x30000000, {}, false},
                           {0x31000000, {}, false}, {0x32000000, {}, true}};
static u32 r[16];
static bool N, Z, C, V;
static uint64_t cycles;

static void stop(const char *why, u32 at) {
    fprintf(stderr, "%s at %08x, pc %08x, lr %08x\n", why, at, r[15], r[14]);
    exit(3);
}
static inline uint8_t *mem(u32 at, u32 size, bool write) {
    if (at & (size - 1)) stop("unaligned access", at);
    for (auto &m : regions)
        if (at >= m.base && at - m.base + size <= m.data.size()) {
            if (write && !m.write) stop("write to read-only memory", at);
            return m.data.data() + (at - m.base);
        }
    stop(write ? "write outside memory" : "read outside memory", at);
    return nullptr;
}
template <class T> static inline T load(u32 at) { T v; memcpy(&v, mem(at, sizeof(T), false), sizeof(T)); return v; }
template <class T> static inline void store(u32 at, T v) { memcpy(mem(at, sizeof(T), true), &v, sizeof(T)); }
static inline u32 nz(u32 v) { N = v >> 31; Z = !v; return v; }
static inline u32 add(u32 a, u32 b, bool carry) {
    const uint64_t wide = (uint64_t)a + b + carry;
    const u32 v = (u32)wide;
    C = wide >> 32;
    V = (~(a ^ b) & (a ^ v)) >> 31;
    return nz(v);
}
static inline u32 lsl(u32 v, u32 n) { if (n) { C = n <= 32 && ((n == 32 ? v : v >> (32 - n)) & 1); v = n < 32 ? v << n : 0; } return nz(v); }
static inline u32 lsr(u32 v, u32 n) { if (n) { C = n <= 32 && ((v >> (n - 1)) & 1); v = n < 32 ? v >> n : 0; } return nz(v); }
static inline u32 asr(u32 v, u32 n) { if (n) { if (n > 32) n = 32; C = ((int32_t)v >> (n - 1)) & 1; v = n < 32 ? (int32_t)v >> n : (int32_t)v >> 31; } return nz(v); }
static bool passes(int c) {
    bool v = false;
    switch (c >> 1) {
    case 0: v = Z; break;
    case 1: v = C; break;
    case 2: v = N; break;
    case 3: v = V; break;
    case 4: v = C && !Z; break;
    case 5: v = N == V; break;
    case 6: v = N == V && !Z; break;
    case 7: return true;
    }
    return v != (c & 1);
}
static void jump(u32 to) { if (!(to & 1)) stop("branch to ARM code", to); r[15] = to & ~1u; }

int main(int argc, char **argv) {
#ifdef _WIN32
    _setmode(_fileno(stdout), _O_BINARY);
#endif
    const auto slurp = [](const char *path) {
        std::ifstream in(path, std::ios::binary);
        return std::vector<uint8_t>(std::istreambuf_iterator<char>(in), {});
    };
    const auto elf = slurp(argv[1]);
    const auto show = slurp(argv[2]);
    regions[0].data.assign(512 * 1024, 0);
    regions[1].data.assign(264 * 1024, 0);
    const auto half = [&](u32 at) { return (u32)(elf[at] | elf[at + 1] << 8); };
    const auto word = [&](u32 at) { return half(at) | half(at + 2) << 16; };
    for (u32 i = 0, at = word(28); i < half(44); i++, at += half(42))
        if (word(at) == 1 && word(at + 16)) {
            const u32 to = word(at + 8);
            memcpy(regions[to >> 28 == 2].data.data() + (to & 0xffffff), elf.data() + word(at + 4), word(at + 16));
        }
    const u32 size = show.size();
    regions[2].data.resize(4 + size + 8);
    memcpy(regions[2].data.data(), &size, 4);
    memcpy(regions[2].data.data() + 4, show.data(), size);
    std::vector<u32> ask{(u32)atoi(argv[3]), (u32)(argc - 4)};
    for (int i = 4; i < argc; i++) ask.push_back(strtoul(argv[i], nullptr, 10));
    regions[3].data.assign((uint8_t *)ask.data(), (uint8_t *)(ask.data() + ask.size()));
    regions[4].data.assign(8 * 1024 * 1024, 0);

    // Function names, for finding where the time goes.
    std::map<u32, std::string> names;
    std::map<u32, uint64_t> spent;
    const bool profile = getenv("PROFILE");
    if (profile) {
        const u32 sections = word(32), each = half(46);
        for (u32 i = 0; i < half(48); i++) {
            const u32 s = sections + i * each;
            if (word(s + 4) != 2) continue;
            const u32 text = word(sections + word(s + 24) * each + 16);
            for (u32 at = word(s + 16); at < word(s + 16) + word(s + 20); at += 16)
                if ((elf[at + 12] & 15) == 2) names[word(at + 4) & ~1u] = (const char *)elf.data() + text + word(at);
        }
    }

    r[13] = 0x20000000 + regions[1].data.size();
    r[15] = word(24) & ~1u;
    uint64_t began = 0;
    std::vector<u32> times;
    while (true) {
        const u32 pc = r[15];
        const u32 op = load<uint16_t>(pc);
        const uint64_t before = cycles;
        r[15] += 2;
        const u32 d = op & 7, a = (op >> 3) & 7, b = (op >> 6) & 7, wide = (op >> 8) & 7, imm8 = op & 255, imm5 = (op >> 6) & 31;
        cycles++;
        switch (op >> 11) {
        case 0: r[d] = lsl(r[a], imm5); break;
        case 1: r[d] = lsr(r[a], imm5 ? imm5 : 32); break;
        case 2: r[d] = asr(r[a], imm5 ? imm5 : 32); break;
        case 3: {
            const u32 v = op & 0x400 ? b : r[b];
            r[d] = op & 0x200 ? add(r[a], ~v, true) : add(r[a], v, false);
            break;
        }
        case 4: r[wide] = nz(imm8); break;
        case 5: add(r[wide], ~imm8, true); break;
        case 6: r[wide] = add(r[wide], imm8, false); break;
        case 7: r[wide] = add(r[wide], ~imm8, true); break;
        case 8:
            if (op & 0x400) {
                const u32 to = (op & 7) | ((op >> 4) & 8), from = (op >> 3) & 15;
                const u32 v = from == 15 ? pc + 4 : r[from];
                switch ((op >> 8) & 3) {
                case 0: if (to == 15) { r[15] = (r[15] + 2 + v) & ~1u; cycles++; } else r[to] += v; break;
                case 1: add(to == 15 ? pc + 4 : r[to], ~v, true); break;
                case 2: if (to == 15) { r[15] = v & ~1u; cycles++; } else r[to] = v; break;
                case 3: if (op & 128) r[14] = r[15] | 1; jump(v); cycles++; break;
                }
                break;
            }
            switch ((op >> 6) & 15) {
            case 0: r[d] = nz(r[d] & r[a]); break;
            case 1: r[d] = nz(r[d] ^ r[a]); break;
            case 2: r[d] = lsl(r[d], r[a] & 255); break;
            case 3: r[d] = lsr(r[d], r[a] & 255); break;
            case 4: r[d] = asr(r[d], r[a] & 255); break;
            case 5: r[d] = add(r[d], r[a], C); break;
            case 6: r[d] = add(r[d], ~r[a], C); break;
            case 7: { const u32 n = r[a] & 255; if (n) { r[d] = n & 31 ? r[d] >> (n & 31) | r[d] << (32 - (n & 31)) : r[d]; C = r[d] >> 31; } nz(r[d]); break; }
            case 8: nz(r[d] & r[a]); break;
            case 9: r[d] = add(0, ~r[a], true); break;
            case 10: add(r[d], ~r[a], true); break;
            case 11: add(r[d], r[a], false); break;
            case 12: r[d] = nz(r[d] | r[a]); break;
            case 13: r[d] = nz(r[d] * r[a]); break; // The RP2040 multiplies in one cycle.
            case 14: r[d] = nz(r[d] & ~r[a]); break;
            case 15: r[d] = nz(~r[a]); break;
            }
            break;
        case 9: r[wide] = load<u32>(((pc + 4) & ~3u) + imm8 * 4); cycles++; break;
        case 10: case 11: {
            const u32 at = r[a] + r[b];
            cycles++;
            switch ((op >> 9) & 7) {
            case 0: store<u32>(at, r[d]); break;
            case 1: store<uint16_t>(at, r[d]); break;
            case 2: store<uint8_t>(at, r[d]); break;
            case 3: r[d] = (int32_t)load<int8_t>(at); break;
            case 4: r[d] = load<u32>(at); break;
            case 5: r[d] = load<uint16_t>(at); break;
            case 6: r[d] = load<uint8_t>(at); break;
            case 7: r[d] = (int32_t)load<int16_t>(at); break;
            }
            break;
        }
        case 12: store<u32>(r[a] + imm5 * 4, r[d]); cycles++; break;
        case 13: r[d] = load<u32>(r[a] + imm5 * 4); cycles++; break;
        case 14: store<uint8_t>(r[a] + imm5, r[d]); cycles++; break;
        case 15: r[d] = load<uint8_t>(r[a] + imm5); cycles++; break;
        case 16: store<uint16_t>(r[a] + imm5 * 2, r[d]); cycles++; break;
        case 17: r[d] = load<uint16_t>(r[a] + imm5 * 2); cycles++; break;
        case 18: store<u32>(r[13] + imm8 * 4, r[wide]); cycles++; break;
        case 19: r[wide] = load<u32>(r[13] + imm8 * 4); cycles++; break;
        case 20: r[wide] = ((pc + 4) & ~3u) + imm8 * 4; break;
        case 21: r[wide] = r[13] + imm8 * 4; break;
        case 22: case 23:
            if ((op & 0xff00) == 0xb000) r[13] += op & 128 ? -(int)(op & 127) * 4 : (op & 127) * 4;
            else if ((op & 0xfe00) == 0xb400) {
                int n = __builtin_popcount(op & 0x1ff);
                u32 at = r[13] -= 4 * n;
                for (int i = 0; i < 8; i++) if (op >> i & 1) store<u32>(at, r[i]), at += 4;
                if (op & 256) store<u32>(at, r[14]);
                cycles += n;
            } else if ((op & 0xfe00) == 0xbc00) {
                cycles += __builtin_popcount(op & 0x1ff) + (op & 256 ? 1 : 0);
                for (int i = 0; i < 8; i++) if (op >> i & 1) r[i] = load<u32>(r[13]), r[13] += 4;
                if (op & 256) { const u32 to = load<u32>(r[13]); r[13] += 4; jump(to); }
            } else if ((op & 0xff00) == 0xb200)
                switch ((op >> 6) & 3) {
                case 0: r[d] = (int32_t)(int16_t)r[a]; break;
                case 1: r[d] = (int32_t)(int8_t)r[a]; break;
                case 2: r[d] = (uint16_t)r[a]; break;
                case 3: r[d] = (uint8_t)r[a]; break;
                }
            else if ((op & 0xffc0) == 0xba00) r[d] = __builtin_bswap32(r[a]);
            else if ((op & 0xff00) == 0xbe00) {
                if (imm8 == 1) began = cycles;
                else if (imm8 == 2) times.push_back(cycles - began), began = 0;
                else if (imm8 == 0) {
                    const u32 leds = load<u32>(0x32000000);
                    const u32 count = times.size();
                    fwrite(&count, 4, 1, stdout);
                    fwrite(times.data(), 4, count, stdout);
                    fwrite(regions[4].data.data(), 4, 1 + leds * (count - 1), stdout);
                    if (profile) {
                        std::multimap<uint64_t, std::string> order;
                        uint64_t all = 0;
                        for (auto &[at, n] : spent) order.insert({n, names[at]}), all += n;
                        int left = 22;
                        for (auto i = order.rbegin(); i != order.rend() && left--; ++i)
                            fprintf(stderr, "%5.1f%% %s\n", 100.0 * i->first / all, i->second.c_str());
                    }
                    return 0;
                } else stop("the program gave up", imm8);
            } else if (op != 0xbf00) stop("unknown instruction", op);
            break;
        case 24: case 25: {
            const bool read = op & 0x800;
            u32 at = r[wide];
            for (int i = 0; i < 8; i++)
                if (op >> i & 1) {
                    if (read) r[i] = load<u32>(at);
                    else store<u32>(at, r[i]);
                    at += 4;
                    cycles++;
                }
            if (!read || !(op >> wide & 1)) r[wide] = at;
            break;
        }
        case 26: case 27:
            if (((op >> 8) & 15) >= 14) stop("unknown instruction", op);
            if (passes((op >> 8) & 15)) r[15] = pc + 4 + (int8_t)imm8 * 2, cycles++;
            break;
        case 28: r[15] = pc + 4 + ((int32_t)(op << 21) >> 20); cycles++; break;
        case 30: {
            const u32 low = load<uint16_t>(pc + 2);
            r[15] += 2;
            if ((low & 0xd000) != 0xd000) { cycles += 2; break; } // Barriers and special registers
            const u32 s = (op >> 10) & 1, j1 = (low >> 13) & 1, j2 = (low >> 11) & 1;
            const u32 offset = (s ? 0xff000000u : 0) | (u32)(!(j1 ^ s)) << 23 | (u32)(!(j2 ^ s)) << 22 | (op & 0x3ff) << 12 | (low & 0x7ff) << 1;
            r[14] = r[15] | 1;
            r[15] = pc + 4 + offset;
            cycles += 2;
            break;
        }
        default: stop("unknown instruction", op);
        }
        if (profile && began) {
            static u32 last = 1, from = 0, to = 0;
            if (pc < from || pc >= to || last == 1) {
                auto next = names.upper_bound(pc);
                to = next == names.end() ? ~0u : next->first;
                from = next == names.begin() ? 0 : (--next)->first;
                last = from;
            }
            spent[from] += cycles - before;
        }
    }
}
