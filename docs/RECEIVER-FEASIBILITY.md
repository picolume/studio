# Which 2026 effects can the current receiver play?

**Milestone 1E · Receiver 0.3.0 · show.bin v5 · Studio schema 2**

Keep the existing export path for the **5:10 stationary hit**. Its 15 Solid ranges match every historical RGB address. Offer the native moving looks only as explicit alternatives. Keep faithful playback of the layered minute blocked pending [receiver compatibility work](IMPLEMENTATION-PLAN.md#1f--receiver-compatibility-for-layered-effects).

| Requested behavior | Decision for v5 | Evidence |
|---|---|---|
| Scene 19 from 5:10 through 5:14.999 | **Exact** in software | Both writers produced identical bytes. All 164 addresses matched on each of 18 prop IDs at the start, middle sample and final millisecond. |
| Climb on unequal runs, moving shield, eye pulse | **Approximate** with Meteor, Breathe and Solid | Direction and several landmarks agree. The tail, lap time, palette, blend and phase at step changes differ. |
| Keep routing LEDs black | **Exact** in the tested segmented looks, **blocked** as a permanent guarantee | Both black runs stayed dark in all sampled segmented frames. A whole-strip override lit all 32 routing addresses. |
| Gold on 83–89 while other lights keep moving | **Blocked** as a selective overlay | The top group replaces the entire prop. Its end reveals the lower clip at its current time. |
| Crossfade two running looks | **Blocked** | Extending the hold under the next clip gave exactly the same output as a cut. |
| One six-range step per 70 ms change | **Blocked** | Scene 20 alone costs 1,716 events. The receiver accepts 512 across the entire show. |

These decisions apply to the [2026 exercise](UPDATED-2026.md) and the tested arrangements. Studio still exports ordinary native clips and whole-prop replacements. Choosing a native substitute changes the look. The experiment adds no export operations, firmware changes or automatic substitutions.

## Reproduce the measurements

Run from `studio/frontend` with Studio's development dependencies installed.

```sh
npm run test:run -- src/core/receiver.test.ts
npm run check:receiver
```

The [frontend tests](../frontend/src/core/receiver.test.ts) need only Studio. They validate the projects through schema 2, check preview addresses against independently derived bands, exercise priority and reject oversized exports.

The second command also needs Go, a C++17 `g++` compiler and the two local sources below. The [source selector](../frontend/scripts/receiver/host.ts) verifies SHA-256 after normalizing CRLF. A different source stops the comparison. To use another checkout location, set the indicated environment variable to an absolute path.

| Source | Default relative to the Studio repository | Override |
|---|---|---|
| General receiver `fe87c19` | `../firmware/picolume_receiver` containing the sketch and Keyframes.h | `PICOLUME_RECEIVER_DIR` |
| Historical show `e0d0e65` | `../../Band Show/Updated Show 2026/prop_receiver_show_2026/prop_receiver_show_2026.ino` | `PICOLUME_2026_SKETCH` |

The [study](../frontend/scripts/receiver/study.ts) compiles [test projects](../frontend/scripts/receiver/projects.ts) and compares the browser bytes directly with [the desktop writer](../frontend/scripts/receiver/desktop/main.go). A [desktop harness](../frontend/scripts/receiver/host.cpp) runs the general receiver's file loader, scheduler, keyframe code and renderers against the bytes. It compares all 18 outputs with one another and samples the historical sketch's incoming and blended colors at the same recording times. The historical sketch supplies the reference only. Its board name does not indicate Studio file support.

**Scope of evidence.** The host captures RGB before the common brightness limit. Both configurations specify 200. Addresses are one-based, with 164 LEDs, 800 kHz RGB hardware and Studio's default GRB order for the test. Storage, time and the pixel buffer are simulated. The experiment does not exercise the installed UF2, NeoPixel brightness rounding, physical wiring, radio, show synchronization or frame rate. It writes temporary test files locally and never opens a device. Physical rehearsal approval remains separate.

## Stationary hit

The [15-range recipe](UPDATED-2026-SCENES.md#scene-19--a-complete-studio-recipe) occupies one group shared by IDs 1–18. The two leg runs occupy 1–50. Black covers 51–77 and 140–144. Ten shield bands cover 78–139, including a single green pixel at 139. The purple eye covers 145–164. The preview test derives the band edges from the final Drive's 429 elapsed steps.

The isolated clip was dark at 5:09.999 and 5:15.000. At 5:10.000, 5:12.000 and 5:14.999 the receiver matched the historical output with **zero differing addresses**. Both encoders produced 2,620 bytes including the four cue entries. The SHA-256 was `75043a27d33fbf86a667d10a32621dedac8ac58fe2a5bbda6fd3924423267a18`.

## Motion and timing

The [one-minute project](CUSTOM-PROP-DESIGN.md) uses 60 BPM for entry. It tries green Meteors on 33 and 17 LEDs, reversing the return, with widths 0.22 and 0.24. The white shield Meteor uses width 0.17. The eye uses purple Breathe. The climb runs at 0.30 cycles/s, then both legs switch to Solid green at level 200. The repeating fast climb runs at 0.86 cycles/s. Shield speeds are 0.14, 0.46 and 0.24 cycles/s. These are test settings, with no claim of a best fit.

The table compares **incoming** heads before any entry blend. A purple head can have a lower maximum RGB channel than the lime pixel behind it. The historical shield column therefore uses the scene's elapsed step count. The final column compares the **blended** historical output with the native candidate across all 164 addresses.

| Recording time | Historical legs | v5 legs | Historical shield | v5 shield | RGB mismatches |
|---|---|---|---:|---:|---:|
| 4:35.000 | 1 / 50 | 1 / 50 | 78 | 78 | 23 |
| 4:35.850 | 9 / 46 | 9 / 46 | 85 | 85 | 93 |
| 4:36.700 | 17 / 42 | 17 / 42 | 93 | 92 | 93 |
| 4:37.550 | 25 / 38 | 26 / 37 | 101 | 100 | 95 |
| 4:38.399 | 33 / 34 | 1 / 50 | 108 | 107 | 95 |
| 4:38.400 | Steady | Steady | 108 | 78 | 82 |
| 4:46.155 | 1 / 50 | 33 / 34 | 111 | 110 | 95 |
| 5:09.999 | 22 / 40 | 17 / 42 | 110 | 108 | 100 |
| 5:15.500 | Steady | Steady | 85 | 85 | 132 |
| 5:16.000 | Steady | Steady | 92 | 92 | 81 |
| 5:19.340 | Steady | Steady | 78 | 80 | 82 |
| 5:34.999 | Steady | Steady | 115 | 127 | 82 |

- **Leg tails.** At 4:36.700, matched heights 15 and 43 both have incoming green level 185. Meteor produced 182 and 191. At 11, the sixth trailing position, the levels were 45 and 36. The historical entry blend also scales both heads to 144 while the native heads remain at 255.
- **Shared step boundary.** At 4:38.400 the legs settle as intended. Splitting the clip restarts both the shield and the eye. At eye address 145 the historical sample is `#A43372` and the substitute is `#3C006E`. Even a matching speed would leave the restart.
- **Shield and pulse.** The 70 ms reference takes 4.34 seconds per lap. The tested 0.24 cycles/s takes about 4.167 seconds. The native tail ends at the strip boundary and the background is black. At 5:15.500 the historical incoming tail wraps to 139 and 138 at levels 79 and 57. Both v5 pixels are black. At 5:16 the eye reads `#5900A4` historically and `#07000D` on v5.

## Layer priority

**Light 83 at 5:15.500.** The outgoing hold supplies purple `#7800DC`. The incoming lime at level 211 supplies `#4AD300`. The historical integer blend at 127/255 yields `#61696E`. The v5 candidate yields `#CCCCCC` from the white Meteor alone. Keeping the hold active until 5:16 left every sampled output unchanged. A fresh seek matched the result of sampling every 20 ms from 5:14 through 5:15.500.

**Seven-light exception.** The [practice accent](EFFECTS-DESIGNER.md#build-b-from-three-layers) uses gold `#FF8200` from 5:20.000 to just before 5:20.300. The lower look here is the native moving substitute. An isolated range cannot be encoded as a complete v5 group. Painting black on either side of 83–89 lost 73 otherwise lit addresses at entry and 75 at 5:20.299. At 5:20.300 the entire strip again matched the uninterrupted candidate, with its head at 94. Only the covering group had its own start time.

## Capacity and whole-project cost

Each file includes the 1,808-byte header and profile table, 52 bytes per event, 10 bytes per key and a 32-byte cue trailer. Cue times are 0, 198, 310 and 474 seconds. Matching props share the event masks.

| Project | Events | Keys | Result |
|---|---:|---:|---|
| Stationary hit | 15 | 0 | 2,620 bytes |
| Minute with five placements, including the split climb | 39 | 0 | 3,868 bytes |
| Minute plus practice accent | 42 | 0 | 4,024 bytes |
| All 33 scene intervals and the ten-minute hold, with the practice accent | 222 | 0 | 13,384 bytes |
| Same project with 286 six-range steps replacing scene 20 | 1,932 | 0 | Blocked |
| Event boundary | 512 / 513 | 0 | 28,464 bytes / rejected |
| Key boundary | 512 | 1,024 / 1,025 | 38,704 bytes / rejected |

**Budget assumption.** Outside scenes 17–20, the project reserves six black ranges per scene and six for the hold. That leaves 290 events for additional detail. It measures a complete timeline with placeholders. A faithful season has no validated budget. The expansion uses direct clip placements to cost the 70 ms example, including the last 50 ms. It omits the internal shield colors and already exceeds capacity. A sequence step in today's editor has a 0.125-beat minimum.

Both writers rejected the over-limit projects. To test the receiver loader separately, the harness inserts a complete additional event or a midpoint key into an otherwise valid file and updates the corresponding count. Both oversized files were rejected. Valid files at the limits loaded on every ID. The key test uses two keys per event and a third on only one event, keeping each span within the local 2–16 key rule.
