# Effects Designer · Compare looks on the same music

[Season workflow](DISCOVERY.md) · [Choose parts and motion](ANIMATION-PARTS.md) · [2026 lighting score](UPDATED-2026-SCENES.md) · [Build a musical sequence](MUSIC-TO-SEQUENCE.md)

**The designer wants volunteers to see a few looks on the same music first.** Give them something specific to watch and a way to say “keep that part.” Let them open the controls for anything they want to change. The same controls should work without AI.

This is a paper walkthrough. Three choices, the comparison controls and the saving behavior are recommendations for a volunteer trial. Milestones 3A through 3D build most of them as Studio previews. Only the [current Studio exercise](#try-a-smaller-version-in-studio-today) describes existing controls. The source timings come from the updated 2026 receiver. The alternatives are original practice designs. No recording was auditioned or hardware tested for this exercise.

## 1 · Start with a musical decision

> “We land on the big hit at 5:10. Keep it still for five seconds. Show me a few ways to bring the shield back to life at 5:15. Leave the eye and leg alone.”

Select **Shield → 5:15–5:35 → Compare looks**. Play from 5:08 so the volunteer hears the approach. Include the change at 5:35 and continue through 5:38 to see the exit. Keep the same recording, playback position, prop, viewing angle, brightness cap and surrounding show for every candidate.

| Candidate | What a volunteer sees on the shield | What to listen for |
|---|---|---|
| **A · 2026 reference** | A bright point with a fading tail circles through moving stripes of green, lime, purple, lavender and white. The rest of the outline stays faintly lit. | Does the return of motion feel clear after the still hit? |
| **B · Soft ribbon** | The same bright point and tail travel over a smooth gradient fixed along the shield. The sharp color changes disappear. | Does a smoother background make the musical line easier to follow? |
| **C · Rising light** | A horizontal band of white rises across a dim purple shield, then starts again at the bottom. Use the same lap duration as A. | Does a larger movement read more clearly from the stands? |

**What stays fixed.** The 5:10–5:15 hit, entry blend from 5:15 to 5:16, purple eye pulse, steady green leg, protected routing and 5:35 transition timing. The outgoing shield remains visible during the three-second exit blend. Include that interval in the change preview. If other changes must start at exactly 5:35 with no carryover, explain the conflict before editing.

**Proposed comparison screen**

- Show the three small prop previews on one timeline with one audio player. Enlarge one look and switch A/B/C at the current instant. Offer a field view for distance and a detailed view for individual lights.
- Let the volunteer play, pause, drag one time marker, replay the same phrase, or return to the unchanged project. Display the time and selected part on every option. Switching options preserves elapsed motion and never starts the sound over.
- Give each option a one-line explanation and a playback status. Separate **Illustration**, **Fits selected receiver** after validation, and **Observed on prop** after a physical check. Show the missing input or unsupported control alongside any limitation.
- If the recording is missing or its version is uncertain, use a silent timed preview with a visible clock. Keep musical fit open. The example uses historical times and assumes no tempo or beat grid.
- **Edit this look** keeps the others available for comparison. **Discard** leaves the original alone. A volunteer can also start from a blank effect or an existing one.

**First follow-up to try**

> “Keep B’s colors. Give it A’s sharp stripes for the first two seconds, then soften them. Shorten the tail. Don’t speed it up.”

Keep B as a comparison. Draft **B2** with crisp edges at 5:15–5:17 and a proposed one-second softening from 5:17–5:18. Keep B’s gradient fixed on the shield. Show the suggested duration and shorter tail as editable choices. The first two seconds include the entry blend. If the volunteer wants two seconds at full visibility, move the softening start to 5:18.

## 2 · Open the effect and change it by hand

The preview stays visible beside the selected effect. Start with **Target**, **Color**, **Motion**, **Brightness** and **Timing**. Expand **Trail**, **Layers** and **Transition** when needed. Picking a light should answer “why is this one this color right now?”

### Color and gradients

Save the ordered colors as **2026 Shield**. The values come from the [reference look guide](UPDATED-2026-SCENES.md#look-guide).

| Stop in B | Color | Value |
|---|---|---|
| 0% | Green | `#00FF28` |
| 25% | Lime | `#5AFF00` |
| 50% | Purple | `#7800DC` |
| 75% | Lavender | `#BE37FF` |
| 100% | White | `#FFFFFF` |

1. **Build the palette.** Select colors from the existing show or enter values. Add, name, reorder, duplicate or remove a swatch. Show affected stops before removing a color. Keep the colors in this draft independent of the saved original.
2. **Choose where the colors live.** **Along path** puts the first color at the bottom of the outline and the last at its end. **By height** gives lights at the same height the same color. **Over time** changes the selected lights together. **On the moving head** carries the colors with the effect.
3. **Place the stops.** Drag a stop or enter a percentage. For B, blend smoothly from one stop to the next. For B2, start with a hard switch at the midpoint between each pair of stops, then widen each transition until it spans the distance between them. Keep stop colors fixed. Show the midpoint color in the preview so a volunteer can reject an unwanted mix.
4. **Check repetition.** On an open path, choose what happens at the ends. On a closed loop, preview the seam and choose whether white blends back to green. A repeats seven-position stripes inside the route. B spans the gradient once across the 62 positions. Changing the color order alone does not reverse the direction of travel.

**Check the distinction.** Pause the preview. In a spatial gradient the lights can show many colors at once. In a time-based color change the entire selected area can be one color at that instant. The 2026 eye changes from gold to purple over six seconds at 4:35 while it keeps pulsing. Those two controls need independent timing.

### Head, trail and brightness

For A, the shield has 62 positions at addresses 78–139. The bright head advances one position every 70 ms, completing a lap in 4.34 seconds. The five-color pattern shifts separately. Keep the movement of the brightness peak and the travel of the colors independently editable.

| Distance behind head | Head | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | Remaining lights |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| A and B · level out of 255 | 255 | 233 | 211 | 189 | 167 | 145 | 123 | 101 | 79 | 57 | 12 |
| B2 · proposed shorter trail | 255 | 205 | 155 | 105 | 55 | 12 | 12 | 12 | 12 | 12 | 12 |

**Volunteer controls.** Choose head width, length behind the head, brightness at the head and tail, fade shape, background level and whether the trail wraps. Show “one head + four trailing lights” so the volunteer can count what changed. Reversing direction moves the tail behind the new direction. An open leg can let its tail leave the path. A repeating shield can wrap from 78 back to 139 without lighting 77 or 140.

Offer lengths in lights or as a fraction of the selected path. A time-based afterglow is a separate choice. Doubling speed makes a fixed-duration afterglow cover more ground. A four-light tail stays four lights long. Changing a tail must leave arrival times intact.

**Brightness has several jobs.** Show the base color, the effect’s brightness at this position, its change over time, the layer’s contribution and the final profile limit. A pulse can rise and fall between a floor and a peak while the hue changes. For the 2026 eye at 5:15, use levels 45–240 with a 1.5-second cycle starting low. Source levels precede the profile limit of 200/255. Apply that limit once. A request to “make the trail dimmer” should leave the head, other parts and hardware setting alone.

### Timing against the music

- **Land on a count.** On an illustrative four-count phrase, start on count one, reach the destination on count four and hold through the fourth count. The trip lasts three beat intervals. “Travel for four counts” reaches the next downbeat. Show both endpoints on the ruler.
- **Keep an exact rate.** A uses 70 ms per position. The 20-second passage contains four complete laps and part of another. Leave that partial lap in place unless the volunteer asks for an exact number of passes.
- **Choose what follows a tempo edit.** A count-based trip follows the approved beat map. A timed pulse keeps its period. Recheck any fixed recording hit that could move relative to a counted effect.
- **Shape a change.** Place points on the brightness, speed, color or width controls. Show the selected point in counts, elapsed time and percentage. Offer an abrupt change, a straight ramp or a gentle start and finish. Scrub across a speed change to confirm the head keeps moving from its previous position.

## 3 · Run several animations together

Give the volunteer one row per part. Expand a row to see its layers. Layers on the same lights need a rule for combining their output. Different parts can run on separate clocks.

| Row during 5:15–5:35 | What runs | What a shield edit must preserve |
|---|---|---|
| Eye · 145–164 | Purple pulse, 1.5 seconds per cycle | Peak times, color and cycle through shield edits |
| Leg · 1–50 | Steady green at 200 before the common limit | Both faces remain steady once the entry blend completes |
| Shield · 78–139 | Palette, moving head and trailing brightness | The chosen start, lap time and exit unless explicitly changed |
| Protected · 51–77 and 140–144 | Black throughout | All 32 stay black even during a full-prop overlay or transition |

### Build B from three layers

1. **Base color** places the gradient along the shield. Leave it stationary.
2. **Moving brightness** scales the base color. Use the table’s head, trail and remaining levels. This gives faint colors behind the brighter head. Adding a second bright copy of the base would change the result.
3. **Optional accent** tests a volunteer correction. In a separate practice copy, replace the output on 83–89 with gold for 300 ms starting at 5:20. Keep the two lower layers running. At 5:20.300 the original effect reappears at its current position. This accent is absent from the historical score.

Let volunteers reorder, temporarily hide, isolate, duplicate and lock a layer. Mark preview-only changes clearly. A muted preview should disclose what will actually export. Switching a layer off for the show is a separate edit.

| Proposed combination | What happens where the layers overlap |
|---|---|
| **Replace** | The upper layer supplies the selected lights. Explicit black makes them dark. Outside its selection, lower layers remain visible. |
| **Mix** | An amount controls the share of each color. At 50% each contributes equally. |
| **Scale brightness** | Retain the lower color and vary its level with the upper layer. |
| **Add light** | Add the color channels. Highlight where they reach their maximum and lose detail. Let the volunteer lower the amount. |

When no rule has been chosen for two competing edits, highlight the affected lights and interval. Offer to isolate the overlap, change the rule or cancel. Recheck protected addresses after combining the layers and scenes.

## 4 · Make transitions visible and testable

**Cut** changes the look at the selected instant. **Fade through black** dimly exits one look before the next appears. **Crossfade** mixes two evolving looks. **Hold a frame** deliberately stops motion on the chosen sample. Show whether color, brightness or both are being held. At 5:10 the historical shield uses a specific palette arrangement at full level. Simply pausing the previous moving head gives a different result.

| Scrub point | What should happen in the 2026 reference |
|---|---|
| 5:09.999 → 5:10 | The fast chase cuts to the [ten stationary bands](UPDATED-2026-SCENES.md#scene-19--a-complete-studio-recipe). No fade. |
| 5:15.000 | The outgoing hold is still visible. The incoming head starts at 78 and the incoming pulse starts low. |
| 5:15.500 | Halfway through the crossfade the incoming head has advanced seven places to 85. Its wrapped tail includes 139 and 138. The moving look must already be running. |
| 5:16.000 | The blend has ended. The head is at 92. A delayed start at 78 would be wrong. |
| 5:35–5:38 | The moving shield and steady leg fade away as the gold eye takes over. Include the outgoing motion in this check. |

**Inspect light 83 at 5:15.500.** The outgoing stationary band is purple. In the incoming chase, 83 is two places behind the head. Its color is lime at level 211. The output mixes those two samples before the shared hardware limit. An inspector should show both contributions, the blend amount and final output. Compare normal playback with a direct seek to that instant. Replaying from the beginning should never be required to get the right frame.

These checkpoints follow the scene table and color calculations in `Updated Show 2026/picolume_v5_receiver_show_2026/picolume_v5_receiver_show_2026.ino` in the separate Band Show workspace.

## 5 · Save what the volunteer actually wants

> “Save that softer chase so we can put it on a different prop. Keep tonight’s version where it is.”

Offer a scope choice with the affected items listed. The proposed default is an independent project copy. Saving a reusable item alone changes no placed lighting.

| Choice | What travels with it | What gets chosen later |
|---|---|---|
| **Save palette** | Named colors and order | Placement of stops, timing and target |
| **Save effect** | Color stops, motion, trail, brightness, clock, ending and editable controls | Compatible target, orientation, adaptation to length and start time |
| **Save layered look** | Effects, layer order, combination rules, transitions and relative timing | Mapping of roles such as outline and focal point to the new prop |
| **Save sequence** | Ordered steps, parts and durations | Placement, repetitions and compatibility with the chosen profile |
| **Use here only** | One reviewed change at this occurrence | No new library item |

**Example library entry — Soft ribbon, revision 1**

- A smooth five-color gradient with a traveling brightness peak and a faint background. Requires one ordered path. Includes the two essential layers of B. Excludes the optional gold accent, eye, leg, source recording, receiver IDs and 2026 wiring.
- Show a thumbnail, short looping preview, editable defaults and notes on what to watch for. Include the example length of 62 lights, 4.34-second lap and nine trailing lights as reference settings.
- On a 31-light path, **keep lap time** gives 140 ms per position. **Keep step time** gives a 2.17-second lap. Offer to keep nine trailing lights or scale to roughly half as many. Show rounding and the actual result. Ask how the tail should end on an open path.
- If a target has no known order, allow a sketch preview and mark the missing information. A saved role called Outline gives no permission to guess the new season’s wiring.

**Handoff.** Save the project and reopen it with the source prop absent from the new target. Confirm that the effect remains editable. For a later revision, show “this use,” “save a new version” and “update selected uses.” List locally edited copies before replacing anything. Removing a library item should leave accepted placements intact. A portable collection for other seasons is a proposal. A recipient should see all required palettes and any unsupported settings before importing it.

## 6 · Review the AI proposal

Before applying B2, show a plain-language comparison.

> **Changed** — Shield only. The gradient starts with hard edges, softens between 5:17 and 5:18 and has four trailing lights instead of nine.
>
> **Preserved** — The 4.34-second lap, 5:10 hit, 5:15 entry, 5:35 exit timing, eye, leg, protected ranges and profile brightness limit.
>
> **Check** — Watch the exit through 5:38. The edited outgoing shield contributes to that blend. Compare B and B2 before choosing.

Allow one undo for the selected draft. Preview, applying to the timeline, saving to the library, writing the show and operating receivers are distinct actions. For a musical comparison AI can use approved times, effect settings and the selected prop map. Local playback can keep the recording on the volunteer’s machine.

**Playback feasibility.** Check the entire show against the selected receiver. Studio currently checks up to 512 events and 1,024 animation keys. At 70 ms per position, the 20-second reference interval alone has 286 distinct step instants including the start. Replacing every instant with a separate six-range step would require 1,716 events even before describing the colors within the shield. This illustrates why the assistant should report an unsupported effect or offer a labeled approximation. Never present a picture-perfect preview as proof of working playback.

The [receiver 0.3.0 study](RECEIVER-FEASIBILITY.md) measured 1,932 events when that expansion was placed in a full timeline with reserved ranges for the other scenes. It also found that overlapping clips choose one look at light 83 and that a seven-light accent hides the other lights on the prop.

## Try a smaller version in Studio today

Milestone 3A added **Custom effect** for the color, trail and brightness controls in section 2. [Try the shorter trail](IMPLEMENTATION-PLAN.md#verify-milestone-3a). Milestone 3B added the layers in section 3 and the blends in section 4. [Inspect light 83](IMPLEMENTATION-PLAN.md#verify-milestone-3b). Milestone 3C added the comparison in section 1. [Compare three looks](IMPLEMENTATION-PLAN.md#verify-milestone-3c). Custom effects, layers and blends only preview in Studio. The steps below use effects that receivers can play.

1. Open **Effects → Sequences → New sequence** on a practice track. Choose **Use prop profile** for a profile with named ranges. Select **Continue**.
2. On Shield, choose **Meteor** for a single-color moving tail. Adjust speed, width and Reverse. On Eye, choose **Solid → Add keyframes**. Set purple at all three keys and try 18%, 94% and 18% brightness at the start, midpoint and end. This illustrates one bounded pulse over a step. It does not loop independently inside that step.
3. On the two leg runs, choose steady green. Set both routing ranges explicitly to Solid black in every step. Review other clips because the current profile does not enforce a permanent blackout mask.
4. Scrub or loop in the editor. Use **Save sequence** for a project template. Place a copy for timeline review with the chosen recording. Save the show to retain the template in the `.lum` file. Editing the template leaves placed copies alone.

Current Studio supports native effects, per-part parameters, animation presets and custom keys. Its built-in assistant can draft a sequence with a name during placement. An assistant relight replaces that part’s lighting settings, so inspect any keys it would remove. You can compare the original with one assistant draft, or several looks for one part, on the same recording. Custom effects with their own colors and trail preview in Studio without exporting. So do layers and moving crossfades. Palettes, effects and layered looks can be saved in the show and fitted to another prop. A collection that travels between shows is a proposed capability. See [current effects and controls](STUDIO-CAPABILITIES.md#effect-reference--l03l04-l10l11).

## First volunteer trial

Ask a first-time volunteer to compare A, B and C on the same excerpt, choose one and explain what they heard that influenced the choice. Ask them to shorten only the trail, explain light 83 during the transition, save the effect and reuse it on the shorter path. Then have them recover the original and point out which result is still only an illustration. Record where the volunteer needed help. Keep the choice of favorite look open.
