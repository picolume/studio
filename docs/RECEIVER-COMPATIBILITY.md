# Receiver compatibility

**One receiver firmware plays every show.** Receiver 0.4.0 plays the v5 files that Studio has always written and the v7 files that carry custom effects, layers, blends, dark lights and parts with their own clocks. Studio picks the format. Nobody has to choose one or switch firmware between shows.

**0.4.0 plays custom looks on a real prop.** On December 22, 2026 the thirteen-look test show played correctly on one 164-light prop with a one-button remote. The full 2026 show, the older format and several props together have not been reported yet. The numbers below were measured on a computer. See [the test on a real prop](#test-on-a-real-prop).

## Which file Studio writes

| Show | File | Receivers |
|---|---|---|
| Only built-in effects, keyframes and split strips | v5, the same bytes as before | 0.3.0 and later |
| Anything with a custom effect, layer, blend, lit dark run or parts that change at different times | v7 | 0.4.0 and later |

**View export checks** says when a show needs 0.4.0 and why. An upload stops for every connected receiver if one of them needs the update. **Receivers → Firmware** installs it from Studio.

## What a receiver declares

In CONFIG mode the receiver writes `PICOLUME.TXT`. Studio reads three lines about playback.

| Line | Meaning |
|---|---|
| `format=5` | Required. Receiver 0.3.0 writes only this line, which means v5 and nothing else. Older Studio builds look for exactly this. |
| `formats=5,7` | Optional. Every show file version the receiver plays, including the one in `format`. |
| `features=…` | Optional. Named playback features beyond those versions. 0.4.0 has none. |

A higher number never implies a lower one. A line that is repeated, malformed or contradicts another leaves the receiver unconfirmed, and Studio uploads nothing to any connected receiver. [The rules](../internal/device/support.go) and [their tests](../internal/device/support_test.go) are checked again in Go before the first write.

A new receiver has to keep `format=5` as long as it plays v5. Otherwise older Studio builds refuse it. Version 6 was a study in this repository and a trial image that was never released. No receiver should declare it again.

## Format v7

The file stores what Studio's preview draws from: clips, looks, layers and blends. [The receiver](../../firmware/picolume_receiver/LayeredShow.h) works out the picture for any moment, so cues, rejoining and radio corrections need no special handling. [One encoder](../frontend/src/core/layered.ts) serves the browser and the desktop app. [The desktop writer](../internal/showbin/layered.go) adds the header, prop table, checksum and cues.

All numbers are little-endian. The 16-byte header and the 224-prop table at the start, and the optional 32-byte `CUE1` block at the end, are the same as in v5. A PicoLume remote needs no update. The 2026 show had its own remote and receiver programs with different radio settings, so both have to be replaced together. The header says version 7 with no events or keys.

A 40-byte directory follows at byte 1,808. It holds the length, an FNV-1a checksum over everything except itself and the cues, and the number of records in each list. The lists follow in this order.

| List | Bytes each | Contents |
|---|---:|---|
| Tempos | 32 | Start in ms and beats, ms per beat, beats per measure |
| Clips | 64 | Start, end, blend, prop mask, track order, and where its spans and layers are. Highest priority first. |
| Spans | 24 | What one part of the strip shows, and when |
| Layers | 32 | Time, lights, rule and amount |
| Custom effects | 64 | Color, motion and brightness controls |
| Dark lights | 32 | Prop mask and lights |
| Height lists | 8 | Where each list of light heights is |
| Looks | 20 | A built-in effect or a custom effect, with its colors and keys |
| Color stops, light ranges, heights | 4 | |
| Keyframes | 10 | As in v5 |

A show can use 2,048 spans and layers, 1,024 keyframes and 96 KB. The receiver checks every record before it plays anything. A file with a wrong length, checksum or value is refused as a whole.

## What was checked

```sh
go test ./...
cd frontend
npm run test:run
npm run check:receiver
npm run check:speed
npm run check:board
```

`check:receiver` needs the [1E toolchain and sources](RECEIVER-FEASIBILITY.md#reproduce-the-measurements). The last two need `arduino-cli` and the `rp2040:rp2040` core. None of them looks for a device.

| Check | Result |
|---|---|
| Existing v5 files | Ten shows, including the full 2026 timeline, draw exactly as on released 0.3.0 over 97,758 sampled frames. |
| Built-in effects inside v7 | All sixteen match v5 exactly, whole and split, with and without keyframes. |
| Custom looks | The 2026 minute, the full 2026 show and 400 random designs stay within one of 255 levels of Studio's preview over 169,124 sampled frames. In ten of those frames a light sat exactly on a hard edge and rounded to the other side. |
| Writers | The browser and the desktop app write the same bytes. |
| Damaged files | Cut, extended and altered files are refused. 400 files that were altered and given a valid checksum never made the player read or write outside its memory. |
| Older receivers | 0.3.0 refuses every v7 file. |

[The random designs](../frontend/scripts/receiver/randomShow.ts) mix every control with tempo changes, four props of two kinds, dark lights, overlaps and long blends.

## Speed and memory

`check:speed` compiles the playback code for the Pico's processor and [runs it one instruction at a time](../frontend/scripts/receiver/cpu.cpp). Its colors match the desktop build exactly. The times are estimates for 125 MHz. They leave out flash cache misses, the radio and the display.

| Show, 164 lights | Usual frame | Slowest frame |
|---|---:|---:|
| 2026 show in v5 | 0.4 ms | 1.1 ms |
| 2026 show with custom looks | 1.2 ms | 3.9 ms |
| Sixteen layers over the whole strip during a crossfade | | 19.4 ms |

Sending 164 lights takes about 5 ms more.

| Firmware | Flash bytes | Global RAM bytes | RAM left |
|---|---:|---:|---:|
| 0.3.0 | 128,968 | 49,452 | 212,692 |
| 0.4.0 | 140,176 | 50,008 | 212,136 |

A show takes its file size out of what is left, up to 96 KB.

## Test on a real prop

`npm run check:board -- <folder>` saves the 0.4.0 image, the remote image, three shows and the 0.3.0 image to go back to. The shows are set for 164 lights that take red first, like the 2026 props. Use one receiver on a bench first.

1. Copy the current `show.bin` from the receiver and the remote to the computer. Note the prop ID. If they run the 2026 programs, there is no `show.bin`. Keep those sketches to go back to, and install the remote image as well. It works with [one button](../../firmware/picolume_remote/README.md#remotes-with-one-button) too.
2. Hold BOOTSEL while connecting the receiver and copy `PicoLume-0.4.0.uf2` to the drive.
3. Reconnect while holding CONFIG. The display should say **Firmware 0.4.0** and **USB v5 v7** with the same prop ID.
4. Copy `show-3-older-format/show.bin` to the receiver and the remote. Restart both and press Play. It should look as it did on 0.3.0.
5. Do the same with `show-1-looks`. It goes through thirteen looks of eight seconds each. The display shows the frame rate beside **MODE**.
6. Press A, B, C and D, then Stop. Switch the receiver off and on in the middle of a look. It should pick up at the right place.
7. Do the same with `show-2-full-2026`. Check the 5:10 hit, the blends and the dark runs.
8. Repeat with a small group, then with the intended rig.

To go back, install `go-back/PicoLume-0.3.0.uf2` the same way and return the saved `show.bin` files. 0.3.0 refuses v7 shows and stays dark.

With USB connected, a serial monitor at 115200 prints one `FRAMES` line a second. `draw_max_us` is the slowest calculation and `frame_max_us` the longest time between two frames, including the radio and the display.
