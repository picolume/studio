# Receiver compatibility for layered effects

**Milestone 1F is in progress. Studio still exports and uploads v5 only.** The first experiment pairs a desktop C++ player with independent TypeScript and Go writers. It tests whether a compact set of layers can reproduce the [2026 minute](RECEIVER-FEASIBILITY.md) while retaining v5 playback. Studio produces no layered file. A separate command builds [a trial image and files](#time-the-layered-player-on-a-board) for timing one board.

## Reproduce the checks

Start in `studio`. The unit tests need only Studio and its dependencies. The last command uses the [1E toolchain and pinned checkouts](RECEIVER-FEASIBILITY.md#reproduce-the-measurements) to build the host player in a temporary directory, run both studies and remove the files.

```sh
go test ./...
cd frontend
npm run test:run
npm run check:receiver
```

## What passed on the host

| Check | Result |
|---|---|
| Existing v5 files | The candidate delegates to the 0.3.0 loader and scheduler. Sampled RGB matched the original for all nine valid test projects, including a changing color key, 512 events and 1,024 keys. Playback also matched after removing each optional cue trailer. Both loaders rejected the oversized v5 cases. |
| Version dispatch | The 0.3.0 loader rejected every experimental file. The candidate rejected unknown versions, damaged headers, wrong lengths and malformed records. A failed load never tries another version. |
| Moving minute | All 164 source RGB values matched the historical renderer at every 20 ms step from 4:35.000 through 5:38.000 inclusive. That covers 3,151 frames for each of 18 simulated IDs. Separate probes include the last millisecond before the climb ends, the 5:10 cut and the exit fade. |
| Clock jumps | A–D resolve to 0, 198, 310 and 474 seconds. A fresh load at 5:15.500, a correction to C and a backward jump followed by a seek all gave light 83 the reference color `#61696E`. The v5 substitute gave `#CCCCCC`. These jumps simulate show time directly. |
| Replacement | At 5:20.000 and 5:20.299 only lights 83–89 change to gold. Every other address keeps its reference value. At 5:20.300 the underlying motion matches across the strip. Even a whole-strip gold layer leaves 51–77 and 140–144 black. |

The [comparison](../frontend/scripts/receiver/checkLayers.ts) checks both writers byte for byte before playback. The historical sketch supplies expected RGB independently of the [candidate player](../frontend/scripts/receiver/layers.h). The practice accent is a separate addition to that reference.

## File and memory budget

| Experimental project | Layers | Bytes |
|---|---:|---:|
| Minute with neighboring scenes for the fades | 32 | 1,824 |
| With seven-light accent or whole-strip override | 33 | 1,880 |
| Full timeline with the accent and placeholders | 201 | 11,288 |
| Record limit | 512 | 28,704 |
| One additional record | 513 | Rejected by both writers and independently by the player |

The timeline includes scenes 16–21, then reserves six black ranges for each remaining scene and the ten-minute hold. The 311 spare records are an estimate. The rest of the season still needs a real arrangement. The player allocates 28,672 bytes for records even for small programs and scans the records for each pixel. Frame time on a board remains unmeasured. [Memory use](#time-the-layered-player-on-a-board) is known from the compiler.

## Experimental format

Version 6 with the tag `L1` is local to this study. It models one common RGB strip profile across consecutive prop IDs. The test rig uses 164 lights and cap 200. The [TypeScript writer](../frontend/scripts/receiver/layers.ts) validates the program and fills defaults. The [Go writer](../frontend/scripts/receiver/desktop/layers.go) receives the same normalized values. Neither writer is connected to Studio's export commands.

All integers are little-endian. The 32-byte header contains the existing 32-bit magic, 16-bit version, record count and LED count, byte cap and prop count, 16-bit stride, two tag bytes and four 32-bit cue times in milliseconds.

| Record offset | Fields |
|---|---|
| 0–19 | Five 32-bit times in ms for start, exclusive end, fade, period and tint ramp |
| 20–25 | Three 16-bit values for zero-based offset, length and virtual height count |
| 26–33 | One byte each for kind, reverse, low, high, trail, loss, band width and color count |
| 34–35 | Reserved, zero |
| 36–55 | Five 32-bit RGB values, high byte and unused slots zero |

Solid, pulse, climb, chase and protect use kind IDs 1–5. The player starts each pixel at black and processes covering records in file order. Each clock runs from its own start. A fade mixes the current lower color with the current upper color using integer weights out of 255. Protect forces black regardless of later records. The climb maps both leg runs to 33 heights. The chase period is a step time, while pulse and climb use a full cycle.

## What a receiver declares

In CONFIG mode the receiver writes `PICOLUME.TXT`. Studio reads three lines about playback.

| Line | Meaning |
|---|---|
| `format=5` | Required. Receiver 0.3.0 writes only this line, which means v5 and nothing else. Older Studio builds look for exactly this. |
| `formats=5,6` | Optional. Every show file version the receiver plays, including the one in `format`. |
| `features=L1` | Optional. Named playback features beyond those versions. |

A higher number never implies a lower one, and a version never implies a feature. A line that is repeated, malformed or contradicts another leaves the receiver unconfirmed, and Studio uploads nothing to any connected receiver. The panel names each prop and the reason. A receiver that also plays v6 still takes today's v5 shows beside one that does not. [The rules](../internal/device/support.go) and [their tests](../internal/device/support_test.go) are checked again in Go before the first write.

A new receiver has to keep `format=5` as long as it plays v5. Otherwise Studio builds from before this change refuse it.

## Time the layered player on a board

`npm run check:board -- <folder>` compiles the released receiver and a trial with both players, using `arduino-cli` and the `rp2040:rp2040` core 5.5.1. It never looks for a board. [The trial](../frontend/scripts/receiver/board.ts) is made from the pinned 0.3.0 source with a few added sections, and `npm run check:receiver` runs that same sketch on the computer. There it matched the released receiver on every v5 test file and the layered prototype on the minute and the full timeline.

| Image | Flash bytes | Global RAM bytes | RAM left |
|---|---:|---:|---:|
| Released 0.3.0 | 160,020 | 49,472 | 212,672 |
| Trial | 162,316 | 78,200 | 183,944 |

The strip buffer, stack, radio and file system share what is left. Flash and RAM do not say whether a frame is drawn in time.

**This trial has not been run.** Use one spare receiver with a 164-light WS2812B prop, away from a rehearsal. The remote needs `minute-v5.bin` for the whole trial. It takes its cue times from its own file and cannot read a v6 file.

1. Copy the current `show.bin` from the receiver and from the remote to the computer. Note the prop ID. Then put `minute-v5.bin` on the remote as `show.bin`.
2. Hold BOOTSEL while connecting it and copy `trial-receiver.uf2` to the drive.
3. Reconnect while holding CONFIG. In Studio, **Receivers → Firmware** should read `0.4.0-trial · v5, v6 · L1` and **Compatible**.
4. Copy `minute-v5.bin` to the drive as `show.bin`, eject it and reconnect without CONFIG. Keep USB connected and open a serial monitor at 115200.
5. Start the show from the remote. The receiver prints one `TRIAL` line a second while it plays. The minute begins at 4:35. Cue B starts at 3:18, the nearest cue before it, and cue C at 5:10. Record `draw_max_us` and `frame_max_us`.
6. Repeat with `minute-v6.bin`, `timeline-v6.bin` and `full-list-v6.bin`. They show the same minute with 32, 201 and 512 layers in the file. Compare each with the v5 line. Then try `stress-v6.bin`, where 512 layers cover every light at once. No design needs that. It shows whether the format needs a limit on overlapping layers, and it may be too slow to answer the remote.
7. During `minute-v6.bin`, press C and D, then Stop. Switch the receiver off and on in the middle of the minute. Watch lights 51–77 and 140–144, which must stay dark.
8. Copy `restore-receiver-0.3.0.uf2` in BOOTSEL mode, then put the saved `show.bin` files back on the receiver and the remote. Check the show, cues and Off again.

For v6, `draw` covers calculating the lights. For v5 it can also include sending them. `frame_max_us` is the longest time between two draws, including the strip, the radio and the display. It is the number to compare.

## Remaining release checks

1. **Finish negotiation.** [Reading and enforcing declarations](#what-a-receiver-declares) is done for uploads. Studio does not remember what disconnected receivers declared, so an exported file cannot be checked against them. That and a separate review for any substitute are needed before Studio can export a layered show.
2. **Run on hardware.** Start with [the board trial](#time-the-layered-player-on-a-board). Verify memory, frame deadlines, radio corrections, rejoining, A–D and Off on one identified receiver, then a small group and the intended rig. Measure the physical strip at the shared cap, including both dark runs, the cut, blend and accent. The software comparison ends before output brightness scaling.
3. **Rehearse recovery.** Restore the matching Studio build, project, receiver firmware and v5 file. Check the old show, cues and Off on hardware before enabling any new export.
