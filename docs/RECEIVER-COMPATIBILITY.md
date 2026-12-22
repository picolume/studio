# Receiver compatibility for layered effects

**Milestone 1F is in progress. Studio still exports and uploads v5 only.** The first experiment pairs a desktop C++ player with independent TypeScript and Go writers. It tests whether a compact set of layers can reproduce the [2026 minute](RECEIVER-FEASIBILITY.md) while retaining v5 playback. No board image or downloadable layered file is produced.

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

The timeline includes scenes 16–21, then reserves six black ranges for each remaining scene and the ten-minute hold. The 311 spare records are an estimate. The rest of the season still needs a real arrangement. The player allocates 28,672 bytes for records even for small programs and scans the records for each pixel. Board RAM use and frame time remain unmeasured.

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

## Remaining release checks

1. **Negotiate capabilities.** Current firmware reports a single `format=5` in `PICOLUME.TXT`. Studio identifies blocked props and drives and requires a confirmed device identity, firmware and v5 on every upload target. Missing, conflicting or higher format declarations cannot grant support. A future receiver must explicitly report accepted versions and features. Check every target again before writing, and require a separate review for any substitute.
2. **Run on hardware.** Verify memory, frame deadlines, radio corrections, rejoining, A–D and Off on one identified receiver, then a small group and the intended rig. Measure the physical strip at the shared cap, including both dark runs, the cut, blend and accent. The software comparison ends before output brightness scaling.
3. **Rehearse recovery.** Restore the matching Studio build, project, receiver firmware and v5 file. Check the old show, cues and Off on hardware before enabling any new export.
