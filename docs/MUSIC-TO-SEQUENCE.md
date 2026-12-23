# First design review · Make the lights fit the music

[Discovery guide](DISCOVERY.md) · [Current Studio](STUDIO-CAPABILITIES.md) · [AI tasks](AI-CAPABILITIES.md) · [Gaps](STUDIO-GAPS.md) · [Access](AI-REQUIREMENTS.md)

**Handoff priority identified by the designer** — Future volunteers will likely have the most difficulty creating custom sequences that match the music. The first test of AI assistance should be whether a new person can hear an idea, see it on the props, adjust it and explain why it works.

This is a discovery exercise. The example uses real starter timing and an invented creative brief. The proposed assistance has yet to be built or tried with volunteers.

For an example from prior band work, see [the 2026 eye, shield and leg at the 5:10 hit](SEASON-EXAMPLES.md#map-a-phrase-before-assigning-a-button). Use this shorter starter exercise to practice one phrase after choosing the season's hardware and importing the complete reference recording.

## A volunteer's first successful sequence

> “I want the first trio to build up to the ending. Make them gold when they get home. I don’t know which effects to use.”

A useful first reply could be “The trio reaches Home at 30 seconds, four counts before the music ends. I’d bring them in with blue, add motion, then hold gold through the finish. Would you like to see a quieter version or one with more movement?”

The assistant can infer the **formation arrival** from the drill. It needs a listener or confirmed musical cue to know whether that is the intended **musical hit**. If the volunteer says “on the last note,” play the lead-in and let them mark that note. Never invent its time from the duration.

### Try it today in the 18-prop starter

1. Open **Field Lights**. Listen from **Sweep** into **Finale**. At 120 BPM, one count lasts half a second. Cue D begins at 24 seconds. Home is at 30 seconds.
2. In **Sequence**, add a top track targeting **Trio 1**. Keep **All props** below it. Pause and set the playhead to beat 48, at Finale. The custom editor takes its snapped start from the playhead.
3. Open **Effects → Sequences → New sequence**, choose the trio track and **Entire strip**. Use the three rows below for one pass. Use separate steps so the gold arrival can be moved precisely.
4. Loop the strip preview to inspect movement. Give it a descriptive name such as *Home in gold* and choose **Save sequence**. Reopen that template at beat 48, check the trio track, set one play and choose **Save & place**. On a fresh overlay track, a replacement warning is a reason to check the target.
5. Listen in the main editor from two counts before Finale through the end. Inspect the shape in Overhead and the details in LED strips. Confirm the other trios kept their lighting. Undo the placement to try an alternative. Saving the template first keeps it available when you undo. If you create and place a new template in a single action, Undo removes both. **Save** the project to keep the result.

| Counts within the phrase | Show beats, end excluded | Show time | More motion | Quieter alternative |
|---|---|---|---|---|
| 1–8 | 48–56 | 24–28 s | Blue Wipe | Blue Solid with Fade in |
| 9–12 | 56–60 | 28–30 s | Blue Chase | Blue Breathe |
| 13–16 | 60–64 | 30–32 s | Gold Solid | Gold Solid |

The gold **starts on count 13**. Making a 16-count chase and adding gold afterward would put the hit outside the show. The two choices preserve the same target, hit and ending so a listener can compare motion alone. Color and effect choices are suggestions.

**Expected checks** — Eight plus four plus four counts fill the phrase. Each option adds three native clips on an empty overlay track. The 21-event starter should use 24 events, with no extra events for the template. The Fade in preset also consumes two animation keys. Props 1–3 should be gold at beat 60 and props 4–18 should still have Energy. The [earlier two-step example](AI-ACCESS.md#worked-draft-for-field-lights) uses 23 events.

### A worksheet for the band's own music

Use a copy for each phrase. The volunteer can point to a sound or tap along instead of calculating beats. Leave uncertain answers open until someone listens.

| Prompt for the listener | What to capture |
|---|---|
| Which performance are we using? | Recording version, section and a recognizable lead-in. |
| When should I start watching? | Sound, tapped time, measure or rehearsal mark. Include any pickup. |
| What is the one moment we must get right? | A description of the sound and the desired visible result, such as “all gold when the chord lands.” |
| What should happen before and after? | Build, hold, contrast, silence, release or return to the underlying lighting. |
| Who should stand out? | Group, role or prop part. Identify who must remain unchanged. |
| What should we avoid? | Protected cues, forbidden effects, equipment limits and any uncertain assumptions. |
| How did it feel after listening? | Early, late, right on, too busy or unclear. Note what changed on the second try. |
| What should the next person know? | One sentence explaining the choice, the approved version and any physical check still due. |

For a second pass, remove the effect names from the exercise. Ask the volunteer to describe the music in their own words. This tests whether the sticking point is finding the beat, imagining a look or operating the editor.

## When parts change at different times

Imagine a 16-count passage with a base and a tip. The base changes color after eight counts. The tip changes after four and twelve. The existing step editor gives both parts the same step boundaries, so lay out every change together.

| Phrase counts | Base | Tip | What changed |
|---|---|---|---|
| 1–4 | Blue | Black | Opening |
| 5–8 | Blue | Gold | Tip only |
| 9–12 | Purple | Gold | Base only |
| 13–16 | Purple | White | Tip only |

This gives four shared steps and eight part events for one play. The solid colors carry cleanly across steps. Substituting an uninterrupted moving chase for the blue base raises a different question. A new step can restart that motion even when the chosen effect is unchanged. A designer needs a way to specify “keep moving from where you were” or flag the approximation.

With smaller props on a different track, use the same musical anchors but choose their own steps and strip lengths. Avoid reusing a segmented template on incompatible strips. Compare all groups together at the intended hit. A sync affects the shared clock even when only one group's look visibly changes.

## How the assistant should help, step by step

| Decision | Evidence to collect | Proposed help and stop condition |
|---|---|---|
| Find the music · T01–T02 | Selected recording, decoding status, duration, offset and version | Check sound locally. If there is no recording, design by counts and label synchronization unverified. Never ask for a cloud upload by default. |
| Find count one · T02–T03 | Taps, pulse estimate, existing tempo segments, a human-marked downbeat and a later check | Offer normal, half or double tempo when plausible. Audition a count-in against the recording. Preserve a pickup when the designer wants it lit. |
| Identify the phrase · T04, X01–X02 | Start, hit, release and end from markers, counted measures, set arrivals, waveform or a listener | Return times, counts and the source of each point. Ask about the uncertain point with the biggest effect on the design. Distinguish a hit's start from the end of a sustained note. |
| Establish intent · X03, X09 | Main visual focus, palette, energy, required stillness, effects to avoid, other groups to protect | Give two short options with the same constraints. Let “keep this moment dark” override a suggested accent. |
| Choose targets · R03–R06, L01–L02 | Group members, prop IDs, profiles, part names, priority, locks and preview flags | Resolve “front row” at a stated beat. Check all target strips. Prefer a targeted overlay when preserving a base layer. Explain what it hides. |
| Build the sequence · L03–L10 | Ordered steps, part layout, keyframes, durations and repeats | Work back from the hit. Offer a step list the volunteer can edit. Use native strip effects for reusable templates. Separate field effects into timeline clips. |
| Compare in context · V01–V04 | Audio clock, draft, active tracks, movement, selected strip and full field | Play original and draft from the same lead-in at the same volume. Show both a close view and audience view. Label preview-only flags. Stop immediately on request. |
| Revise by ear · A03 | “Earlier,” “less busy,” “longer gold,” “only the tips” or a new tap | Describe which boundary, step or part changes. Keep confirmed anchors fixed unless explicitly changed. Recalculate overlaps, count totals and costs. |
| Place and check · L07–L08, E01 | Track, span, repeats, replacements, obscured layers, events and keys | Show the exact proposed result before committing. One approved edit. Report separately whether a template, placement or project file exists. |
| Teach and hand off · X08–X10 | Approved intent, confirmed anchors, what may change and last physical observation | Create a short note in the volunteer's words. Ask them to reproduce the idea at another cue. A saved sequence alone cannot convey the musical reason for it. |

## Timing problems a volunteer should be able to describe in plain language

| What they hear or see | Check first | Proposed response |
|---|---|---|
| “Everything is equally late.” | Compare offsets at the first and a later hit. Verify that preview audio is decoded. | Audition one offset correction. Do not move every clip. Check the same two hits again. |
| “It starts right but drifts.” | Compare at least three known points. Check BPM, recording version and tempo changes. | For steady drift, compare candidate tempo against taps. For local drift, isolate a section and preserve earlier anchors. |
| “It follows every other beat.” | Compare tapped count, estimate and the marching pulse. | Offer half and double time for a short listen before changing the map. |
| “The big hit is between counts.” | Check a pickup, syncopation, snap rounding and the intended sound. | Offer a fractional beat. Show the actual time difference and leave other hits alone. |
| “The first note is before beat one.” | Determine whether the pickup needs lighting. | A positive audio offset skips the beginning. For a lit pickup, plan earlier show time and review the effect on every cue. Studio beats cannot be negative. |
| “The chase ends at the right time but the color peaks too soon.” | Compare effect motion, elapsed-time keyframes, tempo boundaries and the intended peak. | Move the key or split at the anchor. Changing speed alone does not move the step boundary. |
| “The repeat lands late after the tempo change.” | Convert each repeat through the tempo map and compare with confirmed audio accents. | Decide whether the intent is equal counts or equal seconds. If the phrasing differs, use a variation for that pass. |
| “It looks right on one prop but disappears in the field.” | Check higher tracks, group membership, mute and solo, brightness caps, part sizing and movement. | Trace the winning clip at the hit for one affected and one unaffected performer. Separate simulation findings from physical observations. |
| “I edited the sequence but the show didn't change.” | Compare the saved template and independent clips already placed. | Offer a new placement with a replacement preview. Never guess which placed clips should be replaced. |
| “The band plays it differently live.” | Identify the rehearsal recording and whether the operator restarts at a known mark. | Offer a cue and count sheet for realignment. A compiled timeline has fixed event times. Live tempo following would require separate research. |

### Worked revisions to challenge the design

- **“Half a count earlier.”** Move gold to beat 59.5, or 29.75 seconds. Shorten Chase to 3.5 counts and hold gold for 4.5. End stays at beat 64. Explain that gold now leads Home by a quarter second.
- **“The last eight counts slow down.”** If the tempo changes from 120 to 96 BPM at beat 56, beat 60 moves to 30.5 seconds and the end to 33 seconds. Moving the tempo marker alone cannot stretch a 32-second recording. Recheck the recording before accepting.
- **“Make the two halves meet.”** For a confirmed 164-LED layout with the center at the 82/83 boundary, use two 82-LED parts and opposite directions during Wipe. Verify physical wiring orientation. Two parts throughout three steps cost six events per pass. The rest of the design stays the same.
- **“Use it twice in the finale.”** Two 16-count passes cannot fit into 16 counts. Offer one pass or a reworked eight-count motif. Two identical eight-count passes would create two gold hits, so confirm whether the finale should remain unique.

## What exists and what needs discovery

Already available in [Studio's sequence editor](../frontend/src/ui/SequenceEditor.tsx) are the step editor, per-part effects, one-pass visual loop, templates and placement checks. The [sequence preview](../frontend/src/ui/SequencePreview.tsx) and [assistant preview](../frontend/src/ui/Assistant.tsx) advance visually. Neither plays the soundtrack alongside that draft. The main editor already has audio playback. Investigate how people would compare **uncommitted** alternatives against the same music without losing their place.

The built-in assistant receives [sampled levels](../frontend/src/core/aiContext.ts) in some scopes. These can suggest loud passages. They do not identify musical instruments, phrases or the intended downbeat. A person marks the hit in **Soundtrack**, and it keeps its time in the recording through later tempo changes. Studio also suggests loudness changes for the person to keep or reject. Whether those suggestions help volunteers has not been tested.

## Volunteer trial to run before choosing a design

Ask each participant to try the current editor first. Then walk through the proposed assistance on paper with the same musical task. Use a new volunteer, an experienced designer and the person inheriting next season's show if available.

1. Play a short excerpt with a pickup. Ask the listener to point to the start, the moment they want gold and the release. Record their own language.
2. Ask them to create the three-step idea, then request an earlier hit and a quieter build. Record where they need help, including count conversion, choosing a track, effect controls and playback.
3. Ask what changed on the other props, how to undo it, whether the template is on disk and whether anything reached a receiver.
4. Give a second volunteer the sequence and a one-sentence note explaining the musical goal. Have them adapt it to another phrase without coaching from the designer.

Record the intended and observed hit, the listener's judgment of timing, time to first satisfactory preview, number of corrections, unintended edits, coaching required and whether the next person can repeat the task. Choose timing tolerance with the band. No volunteer trials or physical tests have been performed for this inventory.
