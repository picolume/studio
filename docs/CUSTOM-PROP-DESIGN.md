# Custom props and independent animation

**Design exercise · Updated Show 2026, 4:35–5:35**\
[Season workflow](DISCOVERY.md) · [Full volunteer walkthrough](UPDATED-2026.md) · [Reference score](UPDATED-2026-SCENES.md)

**The designer starts each season with a different physical prop.** Give them a blank layout and a way to describe how light should travel on that particular build. Once the layout is confirmed, let volunteers work with the names they see on the prop. In this example a volunteer says “run the light up the leg.” Studio should already know where the leg starts, that two runs cover it, and which addresses must stay dark.

This is a paper design for discussion. The 2026 timings and wiring come from the historical program. The proposed controls and AI conversations have not been tested with volunteers. No 2027 shape, strip count or reuse preference is assumed.

## 1 · What should a volunteer see?

**Proposed first screen.** Choose **New prop**. Give it a name, enter the number of addressable units if known and choose **Whole strip** or **Design layout**. For a simple strip, one visible part is enough. For a custom design, [start with a photo, drawing or measurements](PROP-DESIGNER.md), then show two views of the same object side by side.

| Wiring view | Prop view |
|---|---|
| Where does the signal enter? What address comes next? Which ranges are never lit? | What does the audience see? Which pieces move together? What does “up” mean here? |
| Trace in electrical order. Mark actual address boundaries at corners, turnarounds and gaps. Show the first and last number of the selected range. | Draw the shape and select visible parts. Give each a name. Add direction arrows. Show the selected LEDs on the drawing. |
| Selecting 34–50 highlights the physical return run. A chase in address order moves down this run. | Selecting Leg highlights both runs. An upward chase starts from the bottom of both, even though they are wired in opposite directions. |

**Move from drawing to animation.** Use the [geometry and placement walkthrough](PROP-GEOMETRY.md) to distinguish drawn sections, physical runs and animation parts. Allow a provisional motion preview before installation. In the sequence editor, show one row per visible part, a shared ruler against the recording and a preview of this prop. A designer can expand Leg into its two runs. A volunteer can animate it as one part.

### A blank layout worksheet for any season

| Ask the builder | Record in the layout | Check before using it |
|---|---|---|
| How many identical builds are there? What differs? | Profile name and revision, assigned props, actual controller and strip settings. | A reversed copy or different strip length may need a separate layout. |
| Where does each data path begin? | Input location, total address count, wiring order and final address. | Distinguish one continuous strip from separate outputs. Flag unsupported outputs rather than combining their numbering. |
| Where does it bend, turn back, cross or leave the visible face? | A sketch with known address numbers pinned to landmarks. Mark front and back when they overlap. | Follow a single simulated light from input to end. Crossing lines on the drawing do not create a wiring junction. |
| What should never light during the show? | Dark address ranges. Distinguish actual LEDs hidden on the back from bare wire that consumes no addresses. | Check a full visible fill, a whole-strip effect, a transition and a seek. Hidden LEDs stay black in each case. |
| What do you call each visible part? | User-defined names and the one or more ranges that make up each part. | Highlight one part at a time. Account for every address exactly once in the base layout. |
| What motion should count as together? | Travel direction, paired landmarks and whether to match physical progress or move in wiring order. | Compare start, middle and finish. Confirm on the real build before treating a sketch as accurate. |

A photo or drawing could help someone trace a shape. It cannot establish the hidden wiring, LED count, electrical direction or exact spacing on its own. Mark uncertain answers as unknown. Let the volunteer draft with provisional geometry and show those uncertainties before deployment.

## 2 · Put the 2026 design through that worksheet

The historical configuration has 18 matching props, 164 addresses each, RGB order and brightness setting 200/255. Use the same layout for the matching builds. The following is a translation from the reported wiring into proposed animation controls.

| Wiring order | Addresses | In the animation editor |
|---|---|---|
| Leg going up | 1–33 | Leg, bottom to top |
| Leg coming back down | 34–50 | Also Leg, reverse for upward travel |
| Hidden routing | 51–77 | Protected black |
| Shield | 78–139 | Shield, 62 positions along the outline |
| Hidden routing | 140–144 | Protected black |
| Eye | 145–164 | Eye, 20 positions lit together for this passage |

**Six address ranges become three editable parts.** The 32 dark addresses stay in the hardware count but do not become two more animation rows. Apply their blackout after all show effects and transitions. Keep a deliberate full-strip hardware diagnostic separate from ordinary show playback.

### The design test for unequal runs

Use the [animation parts walkthrough](ANIMATION-PARTS.md#scrub-the-first-climb) to check the exact times. The historical climb follows paired landmarks. The preferred first preview for a new “make it go up” request is a horizontal sweep up the drawing.

Ask for **Leg → Climb → Bottom to top**. The historical program maps each of the 17 return addresses to every other height on the 33-address front run. The corresponding landmarks are:

| Physical height | Bottom | ¼ | Halfway | ¾ | Top |
|---|---:|---:|---:|---:|---:|
| Front address | 1 | 9 | 17 | 25 | 33 |
| Return address | 50 | 46 | 42 | 38 | 34 |

The light visits those pairs together. Between matched heights, the sparser side has fewer samples. Reversing one run fixes direction. Matching progress also keeps the two sides together. Treat this correspondence as specific to the reported 2026 wiring. Let the builder place different landmarks on an irregular future prop.

**Important distinction.** At 5:10 the shield displays ten colored bands. Those bands belong to one lighting pattern on the shield. The physical shield remains a single part. A future designer should be able to change the bands without redrawing the prop or changing other sequences.

## 3 · Lay out the minute against the music

For the return to motion at 5:15, use [the effects comparison](EFFECTS-DESIGNER.md). Candidate A follows the historical behavior. B and C are practice alternatives.

**Proposed sequence view.** Each column is a musical passage. Each row can change on its own. The headings give the actual duration, even though the columns below have equal width.

| Part | 4:35–4:45 · Build · 10 s | 4:45–5:10 · Fast motion · 25 s | 5:10–5:15 · Hit · 5 s | 5:15–5:35 · Resume · 20 s |
|---|---|---|---|---|
| **Eye** | Pulse every 2.2 s. Gold becomes purple over 6 s. | Purple pulse every 0.8 s. | Steady purple. | Purple pulse every 1.5 s. |
| **Shield** | Moving five-color chase, 110 ms per position. | Same pattern, 35 ms per position. | Ten stationary bands at full configured level. | Chase at 70 ms per position. |
| **Leg** | Climb once in 3.4 s, then steady green. | Repeat a climb every 1.155 s. | Full green. | Steady green at the lower Drive level. |
| **Entry** | Blend from the preceding gold eye for 3 s. | Blend for 0.5 s. | Cut immediately, no fade. | Blend back to motion for 1 s. |

The original program uses elapsed recording time. Keep the 4:35–5:35 range anchored to the full recording. Audition from just before 4:35 through the start of the next passage at 5:35. Include the preceding gold eye when previewing the first blend and the following fade when checking the exit. The 60 BPM convention in the [existing walkthrough](UPDATED-2026.md) is an entry aid for the main timeline. **Part timing** accepts recording times directly.

### Build it in a volunteer-friendly order

1. **Place the hit first.** Mark 5:10 and 5:15. Choose a stationary purple eye, the [ten exact shield bands](UPDATED-2026-SCENES.md#scene-19--a-complete-studio-recipe) and full green leg. Lock this five-second interval against accidental changes. It happens even if the operator misses the optional sync.
2. **Work backward to 4:45.** Select the eye and set the pulse period. Select the shield and set its chase speed. Select the leg and choose repeated climbs. Let all three run until the hit. At the cut, stop them immediately even if their cycles are incomplete.
3. **Add the approach from 4:35.** Put a single climb on Leg. Set its finish to steady green. Give Eye a six-second color change over its repeating pulse. Start the shield chase at 4:35. These three instructions share a start and have independent durations.
4. **Restore motion at 5:15.** Start the new eye and shield motion at 5:15 and blend it in over one second. The new motion is already a second old at 5:16. Leg stays green as its level changes.
5. **Listen, isolate, then recombine.** Loop the hit with a short lead-in, inspect each part separately, then listen again with every part and prop visible. Compare the approved version and the draft from the same playhead position. Solo is a preview aid. Verify the full exported design too.

## 4 · What exactly does an animation need to remember?

| Proposed control | 2026 example | Why it matters |
|---|---|---|
| Target and direction | Leg, up both faces | One instruction can drive unequal and reversed runs. |
| Start, end and behavior at end | Climb once, then hold green. Later repeat to the hit. | “Once,” “repeat until,” “hold” and “go dark” produce different results. |
| Motion and color timing | Eye pulses every 2.2 s while turning purple over 6 s. | A color transition can finish between pulses. It should not restart brightness. |
| Travel rate | Shield advances one position every 35 ms. Leg uses the same step interval across 33 heights. | Equal time per position gives different lap times. The shield takes 2.170 s and the leg 1.155 s. |
| Appearance | Eye ranges from 45 to 240 out of 255. Shield has a bright moving head, fading tail and dim background. | Period alone cannot reproduce the original appearance. Offer simple presets with exact settings available. |
| Alignment | Start scene motion at the boundary. Continue other parts through a local edit. | The operator must see the same result when playing through, jumping into a passage or looping it. |
| Transition | Cut into the hit. Blend out for one second. | During a blend, sample the evolving outgoing and incoming colors at each address. Both keep their time. |
| Pattern source | Fixed shield bands derived from the last ordinary Drive. | A frozen pattern can be captured at a chosen time. A later change to the source should show a difference before altering the approved hit. |

Use the [reference look guide](UPDATED-2026-SCENES.md#look-guide) for the exact colors and brightness rules. Avoid requiring a volunteer to enter a new step for every LED movement.

## 5 · A conversation to try on paper

**Volunteer** — “Make the leg climb once while the eye changes color. Speed everything up at 4:45 and land on the big hit.”

**Assistant** — “I found the 5:10 hit. I’ll keep it still until 5:15. At 4:35 the leg starts at the bottom on both sides. Should it stay green or go dark when it reaches the top?”

**Volunteer** — “Stay green. I want to see what happens when the leg finishes.”

**Assistant** — “At 4:38.400 the leg becomes solid green. The eye keeps pulsing and reaches purple at 4:41. The shield keeps moving. I can show that transition slowly, then play it at normal speed with the music.”

If the 2026 score has already been supplied, the assistant knows the answer about green and should state it without asking. If the user is designing a new prop, ask only about the unresolved choice. The volunteer should be able to revise one physical part without describing addresses.

**Second edit to test** — “Make just the leg finish half a second sooner.” The draft should shorten the first climb to 2.9 seconds, reach steady green at 4:37.900, preserve both faces, and keep all later timing fixed. This changes what is visible during the final 100 ms of the three-second entry blend. Show that consequence. Do not change the later repeated climb, eye, shield or sync destination.

## 6 · How we will tell if it works

These acceptance checks come from the historical receiver. All except the operator correction at 5:12 are covered by the [comparison below](#what-studio-recreates-today).

| Inspect | Expected result |
|---|---|
| 4:38.399 → 4:38.400 | Leg switches to steady green. Shield head is still around address 108 and eye is mid-transition. Neither starts over. |
| 4:41 | Eye has reached purple. Its pulse is already underway. No other part changes because the color change ended. |
| 4:45.250 | Halfway through the speed change, both the old and new looks contribute. No blackout between them. |
| 4:46.155 | The repeated leg climb starts its next lap. The shield has advanced 33 positions from its start and keeps moving. |
| 5:09.999 → 5:10 | All motion cuts to the approved stationary pattern. Check every visible address and both dark runs. |
| 5:12 | The hit is still stationary. If the operator now corrects to 5:10, the five-second hold runs from that corrected time. With no correction it ends at the original 5:15. |
| 5:15.500 | The resumed chase has advanced seven shield positions. Its colors blend with the stationary pattern. A direct seek should match continuous playback. |
| 5:16 → 5:35 | Motion is fully visible until the next scene starts its fade. The minute does not end in a forced blackout. |

### What Studio recreates today

The minute has been [authored with Studio's own looks](../frontend/src/core/minute.fixture.ts) and [compared with the 2026 program](../frontend/scripts/receiver/checkMinute.ts) every 20 ms from 4:35 to 5:38. Every light is within 3 of 255 levels, except where the table says otherwise. This compares two simulations. It has not been checked on a prop.

| Difference | What it looks like |
|---|---|
| In the repeated climb from 4:45, Studio carries the trail over the top into the next climb. The 2026 program clears it. | Up to six lights near the top of the leg stay lit for the first 0.2 s of each climb after the first. |
| Studio does not round colors during a blend. | At most 3 of 255 levels. |
| Studio colors drift smoothly and the program's move one light at a time. | None with hard color edges placed on whole lights, as in this version. Evenly spaced color stops shift the bands by half a band. |
| The still bands at 5:10 need the shield divided into ten parts. | None. It makes ten rows in **Part timing** during the hit. |
| Receivers cannot play the custom effects or blends. | The minute previews in Studio and blocks export. |

The rest of the show has been [made the same way](../frontend/src/core/production.fixture.ts) and [compared with the program](../frontend/scripts/receiver/checkProduction.ts). Every light is within 4 of 255 levels in all 33 scenes and the ending, except for the climb above and two differences in the finale:

- From 7:54 the bands on the shield and leg glide. The program moves them a whole light at a time, so about 4 in 100 lights show the neighboring band for part of a step.
- At 8:03 and 8:04 the outgoing bands do not reverse while they fade out. This lasts at most 0.2 s.

A second version uses only receiver effects. It needs 267 of the 512 events. Each scene says what it gives up, mostly the color bands, the entry blends and the eye's lowest level. Only the hit at 5:10 needs no note.

**The test for next season.** Start a blank project with a completely different drawing. First try one whole-strip animation. Then give two disconnected visible runs a name of the builder's choosing, specify their directions, and leave a hidden stretch dark. No Eye, Shield, Leg, six-part layout or 164-address default should be required. A new build with the same LED count may have entirely different wiring. Do not carry over a 2026 range, direction or hidden section automatically.

## Today and the proposed design

| Current Studio | What this exercise asks us to add |
|---|---|
| [Prop designer](../frontend/src/ui/PropDesigner.tsx) supports drawing in wiring order, bends, snapping, mirroring, reversing, virtual chase and named ranges. | Pin known addresses to physical landmarks, protect hidden ranges, group separate runs under custom names and define their travel directions. |
| [Route geometry](../frontend/src/core/props.ts) distributes addresses by distance along a drawing. | Check physical locations independently of the length of drawn lines. A drawing with equal-height runs can contain 33 addresses on one face and 17 on the other. |
| [Sequence editing](../frontend/src/core/segments.ts) uses one step duration for every part. On the timeline, [Part timing](../frontend/src/ui/PartTiming.tsx) lets each part change look on its own. A layout change applies across the sequence. | Offer the same timing while building a sequence. Keep animation-specific subdivisions, such as colored bands, separate from permanent wiring. |
| The [assistant](../frontend/src/core/assistant.ts) can draft segmented steps and layouts. Existing proposals use a fixed action vocabulary. | Let an assistant read the verified layout, explain its intended changes by part, audition synchronized alternatives and disclose any render limitations. |
| [Compilation](../frontend/src/core/compile.ts) and the general receiver have finite effect, event and key budgets. | Verify that the approved animation can actually run on the chosen hardware. Report any approximation before export. More editor controls alone cannot guarantee playback. |

**Still open.** Which travel relationships recur across builds, and whether individual animations or complete sequences should be saved across seasons. The designer usually begins with shape and dimensions. Reusing older material should be optional.
