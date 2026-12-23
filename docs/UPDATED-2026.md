# Could a volunteer recreate Updated Show 2026 in PicoLume Studio?

[All 33 scenes and exact lighting instructions](UPDATED-2026-SCENES.md) · [Discovery guide](DISCOVERY.md) · [2025 and 2026 comparison](SEASON-EXAMPLES.md)

**A volunteer can lay out the complete timeline and build a recognizable approximation today.** They can reproduce the static 5:10 hit with existing effects. Studio can now also preview the faithful moving patterns, crossfades, protected wiring and ten-minute ending for [all 33 scenes](CUSTOM-PROP-DESIGN.md#what-studio-recreates-today). [Receiver 0.4.0](RECEIVER-COMPATIBILITY.md) plays those. A shorter test show with custom looks has played correctly on a real prop. The clock corrections still need work. Generating more AI instructions cannot add rendering behavior the receiver lacks.

The benchmark is the **updated automatic show** in the Band Show repository. The operator starts it once, may correct its position at three musical moments and can turn it off. Every lighting change still happens if the operator makes no corrections. Use that behavior to judge a recreation. The separate manual, combined and original versions are useful comparisons only.

## What a first-time volunteer needs in hand

| Item | What to supply | What to do if it is missing |
|---|---|---|
| Musical reference | The approved full-length `band_show_2026_audio.m4a` or a verified time-identical copy. The recorded analysis gives 8:10.773. Start offset is zero. | Work against elapsed time only. Label musical alignment unverified. Ask for the source recording before approving sync. |
| Design reference | [Scene score](UPDATED-2026-SCENES.md), approved palette, protected dark areas, end rules and the three operator cues. | Separate an uncertain creative choice from a timed requirement. Preserve the original until a replacement is approved. |
| Equipment | Physical prop list with receiver IDs, actual LED type, order, brightness, data input and route on each build. | Begin with the historical 18-prop target. Mark any mismatch with the physical build before planning output. |
| Tools | A new Studio project, optional built-in Windows assistant, headphones or speakers and a way to compare a real prop with the intended result later. | A paper review and visual simulation can proceed without a provider or connected receiver. |
| People | A person who recognizes the musical moments and someone who can identify the props and operate the remote. One person can cover both roles. | Keep uncertain choices visible. Do not attribute unconfirmed decisions to the director. |

**Scope of this review.** The original M4A was absent under the expected name in the Band Show and PicoLume checkouts inspected. I used the existing recording analysis, cue sheet, scene data and receiver behavior. I did not listen to the recording, create a project, run the lighting, compile a recreation or test physical hardware. The figures below are design calculations and expected results.

## 1 · Set up the actual 2026 prop

**Volunteer request** — “Set up 18 props that do the same thing. Each one has an eye, a shield and a leg. Two stretches of wire must stay dark.”

1. In **New show**, start with 18 performers and one section. The numbered roles stand in for the 18 props. Use the existing **All props** group and one primary lighting track. The source does not require marcher names, six different trio looks or a drill import.
2. In **Roster & hardware**, check the 18 unique prop IDs. The historical receiver uses 164 RGB addresses at 800 kHz and a global brightness setting of 200. Studio's starter has 164 LEDs but defaults to GRB and 255. Confirm the actual chip and color order before changing the profile. Record 200 as the design target and compare output physically.
3. In **Prop designer**, trace the route from the data input. Enter the boundaries below in wiring order. Keep separate names for both dark runs and both sides of the leg. Assign the profile to all matching props. If any prop differs, separate it for review.
4. Use **Test chase** on the virtual design to check order. The supplied mapping does not establish exact screen coordinates or eye orientation. A picture or physical inspection is needed to approve the drawing.

| Part | LED numbers | Count | Expected behavior |
|---|---|---:|---|
| Leg up | 1–33 | 33 | Bottom to top. |
| Leg return | 34–50 | 17 | Wired downward. Reverse and scale motion to match front height. |
| Back routing | 51–77 | 27 | Always black in show output. |
| Shield | 78–139 | 62 | Bottom around the outline to the top. |
| Eye routing | 140–144 | 5 | Always black in show output. |
| Eye | 145–164 | 20 | Independent color and pulse. |

**Review before moving on.** The six parts cover 164 addresses without overlaps. There are 132 visible and 32 dark. Use the strip view to inspect 50/51, 77/78, 139/140 and 144/145. Both 1 and 50 should be near the bottom of the leg, 33 and 34 near its top. A profile layout alone cannot enforce a blackout. Every present-day segmented step must explicitly paint both hidden runs black. A whole-strip overlay can defeat the layout.

**What AI can help with today.** Given part lengths, the existing assistant can draft a layout on a named profile and create segmented lighting. The volunteer still chooses the actual hardware, draws custom geometry, checks assignments and decides whether a preview matches the build. The assistant cannot infer the physical direction from the LED count.

## 2 · Put the recording and lighting on one clock

**Volunteer request** — “Use the complete recording. Keep every change at its recorded time even if the band changes tempo.”

For this elapsed-time recreation, a practical **working convention** is a flat **60 BPM** map with one Studio beat per second. This is a way to enter timestamps, not an estimate of the music's tempo. Pick it only for this recreation. A musically counted project would instead need a confirmed tempo map and conversions for every boundary.

- Start with **1,091 beats** to leave room for the full end hold. End lighting at beat **1090.773**. The remaining 0.227 seconds are dark. If reviewing just the music, 491 beats suffice for a separate study.
- In **Soundtrack**, import the full reference locally. Confirm the selected recording, length, successful playback and zero offset. Keep any lead-in. Do not apply a tempo estimate or Fit show to music to this working copy. Either can invalidate the time convention or trim the ending.
- Treat 3:18 as beat 198, 5:10 as 310, 5:52 as 352, 7:54 as 474, 8:03 as 483 and 8:04 as 484. One hundred milliseconds is 0.100 of a working beat. Use precise numeric values and check the resulting boundaries. Disable snapping when necessary.
- End the music at **490.773** seconds. Keep the last red-eye frame moving after the audio stops. Any conversion to another clock must preserve that fractional endpoint. The normal time display can hide milliseconds. Verify the underlying values before claiming accuracy.
- Keep a separate list of the 33 scene starts. Add useful navigation marks in Studio. Only three destinations are intentional live syncs. Adding a rehearsal mark also changes where a section loop ends.

The saved audio analysis contains estimates over windows, not an approved count map. The source pulse speeds vary by scene. Do not quantize them to 60 BPM, the analysis estimates or a default 120 BPM.

## 3 · Prove the difficult passage first

The [custom prop and animation design exercise](CUSTOM-PROP-DESIGN.md) walks through this minute in detail, starting from a blank physical design and ending with an edit to just one part.

**Recommended first study** — Build 4:35 through 5:35, scenes 17–20. Include scene 16 if listening to the incoming blend. This minute tests uneven leg runs, three simultaneous rates, an immediate stop, one musical correction and the return to motion. Keep the rest of the show intact when revising.

| Passage | Ask the assistant | What the volunteer should see |
|---|---|---|
| 4:35–4:45 · Build | “Keep the eye pulsing as it changes from gold to purple over six seconds. Climb both sides of the leg once, then stay green.” | One climb finishes at 4:38.400. Eye finishes changing at 4:41. Shield continues moving. Identify any restart introduced at the leg boundary. |
| 4:45–5:10 · Accelerate | “Make the eye pulse every 800 ms, the shield advance every 35 ms and the green climb repeat every 1.155 seconds.” | A half-second blend into three concurrent rhythms. Ask for an approximation report if exact motion is unavailable. |
| 5:10–5:15 · Land | “Cut to the stationary hit below, with every visible part lit. Leave all other times untouched.” | All motion stops at once. The eye is purple, the leg green and the shield has ten colored bands. Both gaps stay black. |
| 5:15–5:35 · Resume | “Restore the moving shield and the 1.5-second eye pulse over one second. Keep the leg green.” | Full motion by 5:16. No press needed. Review an approximation of the crossfade separately from the steady look. |

### A concrete prompt for the current Windows assistant

Use on the prepared 60 BPM practice project. Confirm the target track is named **All props**. The prompt spells out the band layout because the built-in assistant has no automatic access to the Band Show source files.

> On the unlocked All props track, propose one five-beat segmented step at beat 310. Save the sequence as Big hit 2026. Make every part Solid with no keys or motion. In wiring order use Leg up 33 green #00FF00, Leg return 17 green #00FF00, Back routing 27 black, then ten shield bands named S1 through S10. Their lengths are 5, 7, 7, 7, 7, 7, 7, 7, 7, 1. Their colors in order are #5AFF00, #7800DC, #BE37FF, #FFFFFF, #00FF28, #5AFF00, #7800DC, #BE37FF, #FFFFFF, #00FF28. Finish with Eye routing 5 black and Eye 20 purple #7800DC. Use #000000 for black. Leave the hardware profile unchanged. Show any overlaps for review.

Compare the returned draft to the [exact address table](UPDATED-2026-SCENES.md#scene-19--a-complete-studio-recipe). Check the full 164 addresses, 15 parts, one play, no motion and beat 315 end. If correct, apply once and listen in the main editor. Saving a sequence adds a template to the project. Save the .lum separately. This prompt is a suggested exercise, with no guarantee that a provider will return a correct proposal.

**Manual path.** At beat 310 use **Effects → Sequences → New sequence**, select the track, use the prop profile and reduce the sequence to one step. Split only the shield into the ten ranges, set each part to Solid, type the hex colors and set the shared duration to five. Save the template, then place it once. Check the replacement warning before continuing. The 15-part hold and normal six-part looks belong in separate templates because the layout is shared by all steps of a template.

## 4 · Build and review the rest of the show

Use the [scene-by-scene score](UPDATED-2026-SCENES.md) as the order of work. Each row includes its entry blend, period, motion increment and expected result. Keep the scene names even when a look repeats. Record every simplification next to the affected scene.

| Pass | What the assistant should prepare | What the volunteer decides |
|---|---|---|
| 01–08 | A quiet opening, the first moving palette, a climb, faster drive, a true blackout and the return. | Is the eye distinct from the shield? Do both hidden runs stay dark as colors change? |
| 09–17 | Variations of earlier looks with revised rates and global palette positions. Add the 3:18 correction inside scene 12. | Does a jump land mid-climb? Is there an unintended restart or extra flash? |
| 18–24 | Reuse the study, finish the second blackout, reopen the palette and build a six-second purple rise. | Is the five-second hit still? Is the entire visible prop full purple from 5:58 through 6:09.999? |
| 25–30 | Restore quiet, then progress to the last ordinary Drive. Preserve that Drive as the source of the two frozen shield patterns. | Does the finale have room to intensify? Does scene 19 keep its original bands after a finale edit? |
| 31–33 and tail | Stage two intensities of moving bands, switch the eye to red, then keep the pulse alive while the shield and leg become still. | Is the escalation visible? Is the last-second change confined to the intended parts? Does blackout occur ten minutes after music ends? |

A useful instruction at every pass is “List what you preserved, what you approximated, which addresses changed, and what I must listen to or inspect.” The current assistant can propose named sequences, parts, keys, placements and marks. It has limited show context and no general interpretation of these historical sketches. Provide the relevant score excerpt, then switch between Original and Draft on the same recording. Prefer short revisions with one clear comparison.

### Why ordinary clips reach a limit

The [receiver study](RECEIVER-FEASIBILITY.md) checks the 5:10 hit, moving alternatives, crossfade and accent against receiver 0.3.0. Its full timeline reserves six ranges for each unimplemented scene and the post-show hold. The planning estimates below omit those extra details.

| Planning calculation | Interpretation |
|---|---|
| 33 scenes × 6 parts = 198 events | A simple one-step sketch per scene for one shared group. All 18 matching props can share each event. This excludes transitions, the end hold and additional motion detail. |
| 198 − 6 + 15 = 207 events | Replacing scene 19 with its detailed static design adds nine events. This is still a sketch, not a validated compilation. |
| 25 seconds ÷ 0.035 seconds ≈ 714.3 | Scene 18 alone has 715 shield positions in time including the initial state. Encoding each as a separate event exceeds the entire 512-event limit, before other regions. |
| 600 seconds ÷ 0.4 seconds = 1,500 cycles | The ending needs a repeating eye driven by elapsed time. A separate clip per pulse would also exhaust the budget. |

Studio supports 512 events and 1,024 animation keys across the show, with 2–16 keys per animated effect. At the 60 BPM working scale, custom steps start at 125 ms. A fast effect can still move inside a longer step. Its motion needs a suitable effect engine. Repeating a template creates actual clips and costs events. A library entry alone costs none.

## 5 · Give the operator three useful corrections

| Musical moment | Updated 2026 control | Candidate Studio rehearsal mapping | Expected destination |
|---|---|---|---|
| Start | Start from idle | A · Intro at beat 0 | Opening fade. |
| 3:18 sync | Tap Start while armed 3:08–3:28 | B · Build sync at beat 198 | Already three seconds into the climb. |
| 5:10 big hit | Tap Start while armed 5:00–5:20 | C · Big hit at beat 310 | Hard cut to five seconds of still light. |
| 7:54 chaos | Tap Start while armed 7:44–8:04 | D · Chaos at beat 474 | First escalation. Next changes follow nine and ten seconds later. |

**The A–D column is a rehearsal approximation.** In Show settings, bind each slot to its mark. The general Studio remote jumps directly and starts playing. The Updated Show 2026 remote uses one Start button and armed, single-use corrections. The requested ten-button remote is a separate future option. It is unnecessary for this specific three-point benchmark.

For faithful operation, the remote must show the next or armed point, ignore out-of-window taps, consume a used point and earlier ones, and keep running when a window expires. Off wins, cancels the show and clears consumed points. During the ten-minute post-show hold, Start begins a new run. A person calls the live show. The AI can prepare a call sheet without access to the transmitter.

### Rehearsal checks for operator and receivers

**Project → Practice the remote** simulates the general Studio remote, which differs from the guarded 2026 remote described here. With the Studio remote a second press replays the hit, a press outside the window still jumps, and Play/Pause after Stop starts from the beginning. The checks below describe the 2026 behavior.

- **No correction.** Start once and touch nothing. The full timeline, both holds and automatic blackout still occur. A skipped 3:18 correction does not block 5:10.
- **Early and late.** At clock 5:08 or 5:12, a valid press at the actual hit should land at 5:10. Test each on a fresh run. A second press in the same window should not replay the hit.
- **Boundaries.** The first eligibility window includes 3:08 and 3:28. A press just outside is ignored. The last window includes 8:04. Check with the director whether a backward jump from that late point is desirable before changing the historical rule.
- **Delayed receiver.** A receiver that misses a correction burst should join the current phase on a later valid update. Check late startup, restart, loss of radio during playback, delayed or repeated messages and rejoining during the tail. Do not replay earlier looks.
- **Ending.** Compare the eye immediately on both sides of 8:10.773. The pulse continues while the body changes. Test received Off during the hold, Start during the hold and natural stop at 18:10.773 as separate runs.

## 6 · Decide what “recreated” means before deployment

| Result | Evidence required |
|---|---|
| **Timeline drafted** | All 33 intervals accounted for without accidental gaps, three operator points marked and the music endpoint distinguished from the lighting endpoint. |
| **Visual approximation approved** | A reviewer has heard the real recording, reviewed an actual prop, and accepted named differences in pulse, palette, motion, fades and ending. |
| **Faithful recreation demonstrated** | Source timing, masks, phase, colors, transitions, protected hits, late joins, controls and ending agree with the reference under agreed tolerances. No unresolved substitutions. |
| **Ready for a rehearsal** | Saved revision, checked output, identified compatible remote and receivers, run sheet, recovery plan and a supervised rehearsal with the physical rig. |

**Keep the playback systems separate.** The historical show uses firmware with embedded scenes, show identity `18063321` in hexadecimal and its own protocol 4. Studio exports a v5 show.bin for its general receiver and an optional A–D cue block. The historical sketch named for a PicoLume v5 board is a board-specific build of the historical show. Its name does not establish support for Studio's file or remote. Do not replace a working setup on the strength of a preview or matching board name.

For a future Studio prototype, check **Export** for errors, warnings, 512-event and 1,024-key limits. Compare the chosen show.bin to the current revision, review the rehearsal ZIP and run sheet, and label all approximations. Validate one prop before a full set. Check real color order, output timing, receiver coverage and recovery on all 18. The historical design used IDs 1, 6, 12 and 18 as repeaters. Confirm whether the chosen playback system supplies equivalent coverage.

## What must be designed next

| Priority | Needed capability | Decisive demonstration |
|---|---|---|
| First | Time entry in recording seconds with fixed anchors, simultaneous part editing and synchronized local draft playback. | A volunteer stages 4:35–5:35 and adjusts the hit without recalculating beats or changing unrelated cues. |
| First | Always-dark wiring ranges, physical height mapping and independently running parts. | Leg runs rise together while the eye and shield keep different rates. A whole-strip change cannot illuminate the routing gaps. |
| First | Reusable palette motion, bounded eye pulses, scene-local and continuous clocks, and per-address crossfades. | Reproduce the climb, steady hit and 5:15 moving blend. Verify a seek into a blend matches normal playback. |
| Full show | Dense moving bands, reversible directions and a saved reference to a frozen look. | Change the eye alone at 8:04. Recover the ordinary shield at music end. Preserve the different full-level shield at 5:10. |
| Full show | Independent post-show playback, armed corrections, robust run identity and phase recovery. | Run all three correction cases plus a no-press show and the complete ten-minute tail on compatible devices. |
| Handoff | AI-readable scene instructions, validation against the design, visible differences, reviewable batches and an operator brief. | Another person can reopen the project, explain a difference, revise one cue, check the result and recover the approved version. |

The [four inventories](DISCOVERY.md) connect these requirements to other seasons. Treat a manual show, automatic music analysis, formation generation, smaller props and ten dedicated cue buttons as separate needs. None is necessary to establish fidelity to this particular program.

## Source and validation notes

The historical evidence is the local **Band Show** working tree at `e0d0e65` including local revisions. See `prop-profile.json` and the following material inside `Updated Show 2026`.

- `scenes.json`, `cue-sheet.md` and `analysis/audio-analysis.json` supply recording-relative times, palette, scene settings, sync windows and analysis limitations.
- `prop_receiver_show_2026/prop_receiver_show_2026.ino` supplies the active pixel rules, rendering, transitions and ending. `uno_remote_show_2026/uno_remote_show_2026.ino` supplies the operator behavior. The local `picolume_v5_receiver_show_2026` variant targets the newer board.
- `verification.md` reports earlier software and simulation checks on that historical show. Those results do not validate a Studio recreation. It also lists musical and physical checks still pending.

Studio evidence at `7d776b7` includes [project setup](../frontend/src/core/studio.ts), [tempo](../frontend/src/core/tempo.ts), [audio clock](../frontend/src/state/audio.ts), [layout rules](../frontend/src/core/segments.ts), [effects](../frontend/src/core/effects.ts), [preview math](../frontend/src/core/render.ts), [sequence planning](../frontend/src/core/sequences.ts), [assistant limits](../frontend/src/core/assistant.ts), [compiler](../frontend/src/core/compile.ts), [binary format](../frontend/src/core/binary.ts) and the [remote comparison](STUDIO-CAPABILITIES.md#what-happens-when-a-remote-cue-is-pressed--t04t05-e03e04-h01h02).
