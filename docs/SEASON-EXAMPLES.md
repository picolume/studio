# What the 2025 and 2026 programs tell us

[Season workflow](DISCOVERY.md) · [Current Studio and remote](STUDIO-CAPABILITIES.md#what-happens-when-a-remote-cue-is-pressed--t04t05-e03e04-h01h02) · [Music and sequence exercise](MUSIC-TO-SEQUENCE.md) · [Open gaps](STUDIO-GAPS.md#season-planning-and-live-sync)

**Design recommendation.** Give the lighting designer two separate choices. First decide what advances the lighting between presses. Then decide how an operator selects a cue. A single button can start a full show, advance through individual looks or correct the clock. Ten buttons could select ten points on the same continuous show. Button count alone cannot tell Studio which behavior the designer intends.

Evidence comes from the designer's account and a read-only inspection of the sibling **Band Show** working tree at `e0d0e65`, including local updates. Paths below are relative to that repository. They describe what was programmed or proposed. They do not establish which version ran at a performance. PicoLume Studio itself has only been tried by the designer and has no field results yet.

## Five examples worth preserving

| Program | What a press does | What happens without another press |
|---|---|---|
| 2025 · Cycle and Off | Cycle advances through IDs 0–14, wrapping to 0. Off returns to 0. The remote displays current and next. | The receiver runs the selected effect. A flash fades, a glow can stay lit and a chase can keep moving. The last hold can freeze the previous rainbow. Timeout rules also apply. There is no automatic progression through a recorded show. |
| Original 2026 · automatic | Start begins a 27-scene timeline. | Scenes advance through the 8:10.773 reference and a ten-minute end hold. The remote supplies timing updates. |
| Manual 2026 alternative | Cycle triggers one of 14 performance cues. Two flashes at different musical counts require two presses even when the lighting is identical. | Each cue has its own ending. Some go black after a duration, some hold or keep moving until the next press. Going dark does not advance the cue index. Off resets it. |
| Combined 2026 draft | Start launches automatic playback. An eligible press applies an optional accent and aligns the clock. A separate selection gesture can choose an eligible checkpoint. | The timeline continues underneath the accent and remains playable without presses. Its 12 checkpoints were estimates. This draft was superseded. |
| Updated 2026 · active revision in the repository | Start launches the automatic show. During an armed window, another tap moves the show clock to that point. Off cancels and resets. | The 33-scene program continues through a missed sync. Each correction is available once per run. The finale keeps the eye pulsing while other parts hold, then goes dark after ten minutes. |

The **current general PicoLume remote** adds a sixth comparison. It has four direct A–D time jumps from a Studio file. Its Play/Pause button is a transport control. The Band Show sketch named for a PicoLume v5 board contains its own programmed scenes. A shared board name does not establish compatibility between these two show systems.

### Source trail

- `show_2025/Arduino_Uno_Remote_20251029/Arduino_Uno_Remote_20251029.ino` and `show_2025/pico_receiver_20251029/pico_receiver_20251029.ino` contain the Cycle, Off and per-effect behavior.
- `README.md` identifies the active revision and preserved alternatives. `show_2026/README.md` describes the original automatic version. `stupid show 2026/cue-sheet.md` and its Uno sketch describe the manual alternative. `combined_show_2026/README.md` records the hybrid draft.
- `Updated Show 2026/cue-sheet.md`, `Updated Show 2026/uno_remote_show_2026/uno_remote_show_2026.ino` and `Updated Show 2026/picolume_v5_receiver_show_2026/picolume_v5_receiver_show_2026.ino` document the active scenes, button timing and receiver correction behavior. The last sketch was local to the working tree when inspected.
- `prop-profile.json` records reported wiring and remaining calibration questions. Verify against physical hardware before copying it to another season.

## A real design case for Studio

The [complete volunteer exercise](UPDATED-2026.md) and [lighting score](UPDATED-2026-SCENES.md) expand this example to every scene and the full post-show hold.

### Start with the physical prop

The profile called **Small prop** has 164 reported addressable units, just as many as the Studio starter. Physical size and LED count must be recorded separately. This example is specific to that build. It does not establish the design of the approximately 18 large props or of future smaller props.

| One-based addresses | Role | Design requirement |
|---|---|---|
| 1–33 | Leg going up | Start at the bottom and reach the top. |
| 34–50 | Leg returning down the back | Reverse the physical direction and account for only 17 units when matching the height of the 33-unit front run. |
| 51–77 | Wiring run | Remain black during the show. |
| 78–139 | Shield | Control motion and palette independently. |
| 140–144 | Wiring run | Remain black during the show. |
| 145–164 | Eye | Give the eye its own pulse, color and final behavior. |

That is **132 visible and 32 dark addresses**. A whole-strip fill would also light the routing runs without an explicit mask or equivalent black parts. Saving a named layout alone does not enforce that rule. A future assistant should check every placement, including a whole-strip overlay, against the prop design.

### Map a phrase before assigning a button

| Recording time | Intended result in Updated Show 2026 | What Studio would have to preserve |
|---|---|---|
| 4:45–5:10 | Purple eye pulse, fast shield chase and repeated upward leg motion. | Three independent rhythms. Both leg runs travel upward together. Wiring gaps stay black. |
| 5:10–5:15 | Purple eye, stationary colored shield bands and steady green leg. | Immediate landing, five seconds without motion. The shield retains several colors. A single solid shield range cannot express that look. |
| 5:15 onward | Blend into the next movement over a second. | Return to motion automatically even if the operator never pressed a button at 5:10. |

Current Studio offers named parts with shared step lengths. Test whether each rhythm and phase can be represented faithfully. A change on the shield can otherwise restart a moving effect on the leg. Recheck event and key budgets after representing black ranges, split runs and bands. Treat this as a design comparison, with no claim of exact reproduction.

### Then choose the points where the operator can help

| Reference target | Updated 2026 window on the show clock | What to watch |
|---|---|---|
| 3:18 | 3:08–3:28 | Align within the upward build. There is no additional flash or scene boundary here. |
| 5:10 | 5:00–5:20 | The big hit begins the five-second steady look. |
| 7:54 | 7:44–8:04 | The finale chase intensifies. |

For example, if the band reaches the big hit while the lighting clock reads 5:08, an accepted tap advances the clock two seconds. If the clock reads 5:12, it moves back two seconds. The revised program continues from 5:10 either way. An unused window expires. A second press cannot refire that same point in the run. A receiver missing the first transmission can use a later update to join the current phase.

These times are recording-relative in the example. If Studio has trimmed a lead-in using its audio offset, convert each recording time to show time before assigning a mark. A number on the recording is not automatically the same number on the remote.

## Designing for ten dedicated cue buttons

The preferred direction is direct access to ten sync points. **Start with the updated automatic show as a candidate default** and keep manual cue progression available as a separate design need. This is a recommendation for discussion. Ten direct buttons, one-button advance and guarded correction windows are separate choices.

1. Name the musical moment, describe what the operator hears or sees and specify the intended destination. Allow a destination inside a scene. Leave unused buttons blank.
2. Keep the ordered list independent of the button map. Each destination has an identity so inserting a sync point does not silently renumber familiar controls. A single-button sequence may need more than ten entries.
3. Choose what a press means for this show. A manual cue starts an effect. A sync corrects the clock. An accent may also change selected parts for a bounded time. Record how the look ends or what the running timeline does next.
4. Decide whether each direct press works anywhere or only when armed. Consider free seeking in rehearsal and guarded single-use corrections during a performance. Practice starting at a later cue, an early press, a double press, a missed cue, a wrong button, a receiver rejoining and Off during the ending.
5. Generate an operator sheet showing physical button, musical trigger, time, expected look, allowed window if any and recovery. Check the remote and receivers against the same revision. A four-button export must explicitly map a subset or report insufficient capacity. Never drop buttons 5–10 silently.

**Paper exercise.** Place the three documented points on buttons 1–3 for a trial and leave 4–10 empty. Compare a missed button 2 followed by button 3 with a missed Cycle press in the manual version. Direct selection can reach the intended destination without stepping through the skipped cue. Ask the operator how they would recover if they pressed 3 early. Decide on protection against accidental jumps before settling the controls.

The AI can help plan, simulate and explain the sheet. The operator calls the live show. No external assistant needs live transmission privileges for this exercise.
