# PicoLume Studio phased implementation plan

[Architecture review](ARCHITECTURE-REVIEW.md) · [Four inventories](DISCOVERY.md) · [Volunteer handoff](UPDATED-2026.md)

**First deliverable.** A volunteer opens Field Lights, inspects cue D, previews a change to just the first trio, applies it and restores the original with one undo. It must work without a provider account or connected receiver. The built-in assistant should reach the same result through the same planner.

**1A through 1D and 2A through 2D are implemented, including the phase 2 failure drill. 3A through 3D are implemented as Studio previews. 4A is implemented and has been tried only with a generated recording. 4B is implemented as a Studio preview. 4C is implemented. The whole 2026 show has been made in Studio and matches a simulation of the original program, apart from listed differences. A second version made of receiver effects passes the export checks. 4D is implemented, and its simulated remote matches the remote and receiver programs. Nobody has rehearsed with it on real equipment. Nothing from phase 2 has been checked on a real prop. The 1D, 3A through 3D and 4A through 4D volunteer trials are pending. 5A is implemented. It was tested with Studio's own test client and [with OpenAI's Codex](#verify-milestone-5a), without volunteers. 5B is implemented and passes the software tests and the desktop self-test. No commercial AI app and no volunteer has tried it. For 5C, [every feature has a recorded status](AI-COVERAGE.md) and the three software checks pass, without volunteers.** The [1E receiver study](RECEIVER-FEASIBILITY.md) records the software results and the playback limits for later milestones. The [tested baseline](ARCHITECTURE-REVIEW.md#evidence-from-the-review) establishes what to preserve. Inventory IDs identify the detailed requests and gaps. Each milestone defines acceptance tests for a subset of those requests.

## Delivery sequence

| Phase | Demonstration | Dependency and release decision |
|---|---|---|
| 1 · Shared editor operations | One real volunteer edit through review, Apply and Undo | Start here. Keep schema 2 and v5 stable. Assess receiver feasibility alongside this work. |
| 2 · Prop Designer | Draw before installation, verify afterwards and name animation parts | Start planning geometry after 1A. Persist new data only after 2A. |
| 3 · Effects | Compare three looks against one recording and save a reusable effect | Use the clock from 1D and part map from 2C. Only ship playback claims supported by 1E. |
| 4 · Music and rehearsal | Author the difficult minute and hand off a repeatable rehearsal | Start phrase planning after 1D. Use Phase 3 for the animated reference passage. |
| 5 · External AI access | A local AI client inspects the live show and submits a reviewed change | A read-only pilot can start after 1A–1B. Enable proposals only after 1C passes. Extend coverage as later capabilities mature. |

**First release boundary.** Ship 1A–1D as a useful Studio improvement after regression and volunteer review. Record the 1E decision before promising advanced effect playback. A new firmware release, an external AI provider and a finished season are unnecessary for that first demonstration.

## Phase 1 · Shared editor operations

**Traceability** — P07, A01–A03, E01–E04, L06–L09, V01–V04, X16, X27 and X53.

### 1A · Inspect the current project

- Capture the committed show, session and revision, selected IDs and time. Return an overview, focused detail and one export-readiness result. Start with a local rehearsal briefing using existing UI controls.
- **Pass** when Field Lights reports 18 props, six trios, 32 seconds, cues at 0/8/16/24 seconds, 21 events and 2,932 bytes. Edit a cue without saving and see the new time immediately. An empty show reports blocked export. Afterglow reports the selector warning for IDs above 20.
- **Reject** stale document requests. Verify that playhead movement leaves the revision unchanged. A read must leave the show, dirty state, history, audio, disk and devices untouched. Selection or diagnostic text must not expose disallowed names.

### 1B · Share proposal planning

- Separate provider text parsing from validated operations in [assistant.ts](../frontend/src/core/assistant.ts). Keep all 12 existing operations available to the built-in assistant. Use the existing sequence operations for a manual finale edit and the equivalent structured request.
- **Pass** when the [Field Lights example](AI-ACCESS.md#worked-draft-for-field-lights) leaves the base unchanged and creates one proposed overlay. Props 1–3 chase blue from 24 to 30 seconds and turn gold until 32 seconds. Props 4–18 keep Energy. The proposed sequence is saved in the candidate project. Expect **23 events, 3,036 bytes and unchanged cues**. Compare outputs from both paths, allowing distinct generated editor IDs.
- **Reject** ambiguous targets, locked tracks, invalid second actions, out-of-range times, excessive batches and unrelated actions inside New Drill Set. No partial edits or leaked drafts. Include tests at 96 and 97 actions.

### 1C · Apply exactly what was reviewed

- Extract the actual commit from [Assistant.tsx](../frontend/src/ui/Assistant.tsx). Use it for both routes. Attach each draft to its base revision and approved scope. Recheck on Apply. Define cancellation, replacement and duplicate-request behavior.
- **Pass** when Discard preserves the base, Apply installs exactly the reviewed show, one Undo restores 21 events and the original bytes, and Redo restores 23. Recovery and a save/reopen round trip reflect the accepted edit. A repeat click or retried request never adds a second track.
- **Reject or defer** after a conflicting edit, undo, redo, open, drag in progress or unresolved modal change. Test the actual dialog handler, including all changed fields. An outstanding AI response arriving after project replacement must not alter the new show.

### 1D · Hear two versions in context

- Reuse Studio’s local playback clock for the original and one draft. Compare the same selected interval without placing temporary clips. Reuse the selected camera, tempo and audio offset.
- **Pass** when a volunteer can loop 22–32 seconds, switch versions during playback, pause at 30 seconds and identify the three gold props. At the same sampled time each version agrees with its own isolated preview. Switching neither restarts audio nor advances history. Missing audio yields a labeled silent preview.
- **First volunteer trial.** Give someone unfamiliar with Studio the request at the top of this plan. They should identify the targets, compare both endings, reject one proposal, apply another and undo it without the designer operating the controls. Record interventions, confusion and any incorrect output. Retest failed steps before calling the workflow ready.

### 1E · Decide which effects the current receiver can play

**Decision for receiver 0.3.0 and v5.** The [measured results and reproduction steps](RECEIVER-FEASIBILITY.md) support the 15-range hold. Treat the native moving candidates as approximations. Keep faithful layered playback blocked. This study uses the [updated minute](CUSTOM-PROP-DESIGN.md) and the [effect budget example](EFFECTS-DESIGNER.md#6--review-the-ai-proposal).

| Case | Evidence required |
|---|---|
| Stationary 5:10 hit | Compile the 15-range Solid recipe. Check every address, including the two dark ranges. Compare desktop and browser bytes. |
| Unequal leg runs and moving shield | Compare samples at the known landmarks, head and tail. Record differences in motion, phase, brightness, protected positions and cost. |
| Overlay and crossfade | Check the seven-light exception and light 83 at 5:15.500. Identify any effect that restarts or hides a lower layer. |
| Limits | Exercise 512/513 events and 1,024/1,025 total keys with otherwise valid data. Confirm rejection above each limit. Verify the full project budget as well as isolated clips. |

**Pass** when each case has measured results or a reproducible unsupported result, a target version and a disposition of exact, explicitly approximate or blocked. A failed visual match can still complete this investigation. If faithful playback requires new firmware, create a separate compatibility milestone with old-format playback, version negotiation, encoder parity, physical timing checks and rollback. Keep unsupported export disabled in the meantime.

### 1F · Receiver compatibility for layered effects

**Built and working on one prop. A test with several props remains.** [Receiver 0.4.0](RECEIVER-COMPATIBILITY.md) plays existing v5 files unchanged and a v7 format with every look Studio can draw. Studio exports and uploads it. Playback was compared with 0.3.0 and with the preview on a computer, and its speed was estimated on a simulated Pico. The test show with custom looks played correctly on one real prop on December 22, 2026. The rest of item 4 and the rehearsal in item 5 are open.

1. **Compatibility.** Play existing v5 shows unchanged on the new target, including ranges, keys and A–D cues. Keep existing v5 output for compatible shows. Verify the current receiver rejects any new format before playback.
2. **Negotiation.** Identify the receiver firmware, accepted file versions and supported features. Block an unsupported export or upload for an unknown or mixed fleet. Show the affected props and require explicit review of any alternative.
3. **Parity and cost.** Extend both encoders and compare all bytes. Repeat the 1E reference samples, file limits and whole-project checks. Verify direct seeks, continuous playback, cue corrections and rejoining mid-blend.
4. **Physical timing.** Measure output on one identified receiver, a small group and the intended rig. Record frame timing, the shared brightness limit, both dark runs, the seven-light accent, the 5:10 cut, light 83 during the blend and Off.
5. **Rollback.** Rehearse restoring the matched Studio build, project, receiver image and v5 file. Confirm the old show, cues and Off still work before releasing the new combination.

## Phase 2 · Prop Designer

**Traceability** — R01–R07, X17–X18, X28–X29, X31–X45, G38–G39 and G41–G53. Use [reference inputs](PROP-DESIGNER.md), [measured geometry](PROP-GEOMETRY.md) and [logical parts](ANIMATION-PARTS.md).

| Milestone | Deliverable | Pass when |
|---|---|---|
| 2A · Preserve existing work | Versioned migration and a separately saveable plan with unknown strip count | Open legacy and format 2 samples, save a copy, recover and reopen on desktop and web. Existing supported shows produce identical receiver bytes. A future unsupported format is refused with the original intact. A plan with unresolved playback data cannot masquerade as ready. |
| 2B · Draw from dimensions | Typed dimensions, linked corners, curves, loop, mirror, undo and optional local photo or drawing trace | Draw a 36 × 24 × 36 inch route before knowing the strip. Adjust a corner without losing other locks. Detach the reference, save and reopen with geometry intact. No image transfer needed. |
| 2C · Map the installation | Ordered runs, offsets, measured pins, face, protected addresses and discrepancy review | Predict 48 positions at two-inch spacing and one-inch end clearances. Widen Top by two inches. Preview 49 possible positions and the fixed 48-light case. Flag light 31. Reconcile all 164 historical addresses as 132 active and 32 protected. |
| 2D · Direct motion | Select named parts, disconnected spans and paths. Default an unspecified upward request to a level sweep. | The arch’s top lights together during a sweep and sequentially along the path. Select Uprights and Tips with 36 unique lights. On the 2026 leg, pair 1/50, 17/42 and 33/34. Confirm the first, middle and last positions on the real build before labeling it observed. |

**2A project format.** Format 3 adds prop plans. Studio writes it only while a show contains a plan and otherwise keeps writing format 2. Format 2 builds discard fields they do not recognize, so they must refuse a show with a plan. Plan fields are checked strictly for the same reason. Later milestones that add plan fields will be refused by a 2A build instead of being dropped. See [how to verify 2A](#verify-milestone-2a).

**2B measured drawings.** A plan stores corners in millimeters from an audience-view origin, with y upward. The unit setting changes only what is displayed. Entering a length locks it. Later corners then move as one unit, and a closed shape changes an unlocked side to stay closed. An edit that would break a lock or move a fixed corner is refused and names what to release. Reference pictures stay in memory and are never written to the show. Plans saved by a 2A build open at an assumed 0.1 inch per canvas unit with every length marked as drawn. The format number stays 3, and a 2A build refuses a 2B plan. See [how to verify 2B](#verify-milestone-2b).

**2C light maps.** A plan also stores its runs in signal order and any measured lights. A run is one length of strip that shows light, stays dark or is plain wire. Spacing without a count gives a prediction. Spacing with a count keeps the count and reports what is left over or does not fit. A count without spacing spreads the lights evenly. A recorded light keeps its measured position, and Studio reports any disagreement with the spacing. Nothing is renumbered to hide a conflict. When a drawing change moves a light to another section, the notice stays until someone keeps or undoes it.

A profile made from a mapped plan stores a position for every light, or none where the route is not drawn. Such a profile also needs format 3, even after its plan is deleted. Positions affect only the drawing, not receiver bytes. 2A and 2B development builds refuse a 2C plan. They do open a show whose only addition is light positions, and drop those positions on save, so do not edit such a show with them. Released format 2 builds refuse both. Dark runs are labels for now: Studio does not force them off. See [how to verify 2C](#verify-milestone-2c).

**2D motion.** A plan can name selections of lights. Each selection stores ranges of light numbers in travel order, so 50 to 34 climbs the return run of the 2026 leg. Selections may overlap, and removing one changes nothing else. A drawing change that moves a selected light to another section names the selections that use it. A mark that somebody checked a selection on the prop clears when one of its lights moves.

Motion is a preview in the plan. An upward request starts as a level sweep across the whole prop. The other choice follows the chosen ranges in order, together or between the ends and the middle. Dark runs never light. The motion settings are not saved, and no motion reaches a sequence, a profile or show.bin, because it only shows an idea. Saved effects belong to 3A and selected-light overlays to 3B. A 2C build refuses a 2D plan. See [how to verify 2D](#verify-milestone-2d).

**Failure drill.** Assign a shorter or reversed build. Show the affected sequences and unresolved targets. Keep the other builds and prior assignments intact on cancel. Verify the light map in the designer, sequence and detailed test views.

Studio now compares the show before and after any hardware change. **Review hardware change** opens only when the change leaves something behind. It lists clips split for another count, clips whose named parts sit elsewhere, clips that start from the opposite end and saved sequences that no longer fit, with the props involved. Cancel changes nothing. An accepted change is one undo step. Clips are never resized, because retargeting belongs to 3D. Direction is inferred from the two drawings and is reported as not compared when either is missing or the shapes differ. See [how to verify the drill](#verify-the-phase-2-failure-drill).

## Phase 3 · Custom effects and comparison

**Traceability** — L01–L11, X24–X25, X30, X44 and X46–X53. Follow the [effects walkthrough](EFFECTS-DESIGNER.md).

| Milestone | Deliverable | Pass when |
|---|---|---|
| 3A · Create an effect | Palette stops, spatial and time gradients, bounded brightness, speed and trails | A volunteer shortens the nine-light trail to four behind the head. The 4.34-second lap, head level, other parts and hardware cap remain unchanged. |
| 3B · Combine animations | Independent clocks, selected-light overlays, transition controls and output inspection | Inspect the outgoing purple and incoming lime at light 83 at 5:15.500. The incoming head is at 85, then 92 at 5:16. End an accent and reveal the current underlying phase. Protected ranges remain black. Seek and continuous playback agree. |
| 3C · Compare and revise | Three synchronized alternatives on the same excerpt, manual or AI-assisted | Compare A/B/C from 5:08 through 5:38 without restarting music. Revise B using one detail of A. Leave the original and other proposals intact. Display support status and whole-show cost for each. |
| 3D · Save and retarget | Palette, effect, layered look and sequence saved independently with dependency review | Reopen Soft ribbon without the original prop. Compare a 4.34-second lap and a 2.17-second lap on 31 lights. Updating one placement leaves the original and other uses unchanged. |

**3A scope.** A custom effect is a choice beside the receiver effects, on a whole strip or one named part. Color, motion and brightness are stored separately. Every value is computed from the time since the clip started, so a direct seek and continuous playback agree. Its lap can follow seconds or counts. Colors by height use the drawn light positions and follow the path, with a notice, when nobody has drawn them.

Receiver 0.3.0 cannot play these looks. A show that has one is exported for [receiver 0.4.0](RECEIVER-COMPATIBILITY.md). Studio never substitutes a native effect. A show with a custom effect is saved as format 3, which released Studio versions refuse. Format 3 development builds made before 3A do not know this effect and should not be used to resave such a show. Layers and transitions follow in 3B, edges that soften during a clip in 3C, and saving an effect or palette on its own in 3D. Splitting a clip or starting a new step restarts its motion, as it does for receiver effects. See [how to verify 3A](#verify-milestone-3a).

**3B scope.** A clip or step can carry layers and an entry blend, over the whole prop and all of its parts. A layer has its own lights, look, timing and rule: replace, mix, scale brightness or add light. Its lights are listed in travel order, so 50–34 climbs the back of the leg. A blend takes over from whatever played just before on the same track, or from a lower track when there was nothing. The outgoing look keeps moving past its own end, or holds its last frame. An effect can also run from the start of the show, so splitting a clip no longer has to restart it.

A hardware profile can list lights that stay dark. They are applied last, after every track, layer and blend. A profile made from a plan starts with that plan's dark runs. Receiver 0.4.0 masks them too. Splitting a clip, trimming its start or replacing part of it keeps timed layers on the same moment of the music.

The field and the light inspector use one calculation. Layers and blends need receiver 0.4.0. A show with either one, or with dark lights, is saved as format 3. Format 3 development builds made before 3B drop these fields and should not be used to resave such a show. Layer locks, holding only color or brightness, and a blend out into a gap are not included. End on a Solid black clip with a crossfade to fade out. See [how to verify 3B](#verify-milestone-3b).

**3C scope.** A comparison belongs to one part of one placed clip, or to the whole strip when the clip has no parts. An option holds only that part's look. The other parts, timing, layers, blends and hardware limit come from the show, so an option cannot change them. The look in the show is always the first card. Up to eight options sit beside it as A, B, C, and a revision of B is B2. Revising always adds an option.

The passage starts two seconds before the previous clip when that clip began within ten seconds, and ends when the next clip's blend does. It can be changed. All cards draw from one clock and one recording. One light can be explained in any option. Each option is compiled in a copy of the whole show. It is labeled as fitting the receiver or not, with event and key totals. Nothing is labeled as observed on a prop.

A custom effect can now change how soft its color edges are while it plays. A show that uses this is saved as format 3, and earlier format 3 development builds refuse it.

In the desktop app, an assistant can draft up to three looks at a time, including custom effects. Studio checks each reply strictly, refuses it whole if any look is invalid, and only adds options. The request contains the part's looks, its light count, its timing and music levels. Options stay in memory until the show is closed, unless one is saved with **Save look**. Comparing layers, blends, several clips or saved sequence steps is not included. See [how to verify 3C](#verify-milestone-3c).

**3D scope.** A show has its own library of palettes, effects and layered looks. Sequences stay in their existing list. Saving changes no placed lighting. Saving again under the same name adds a version, and earlier versions stay. A saved item needs no prop, so it opens after its original prop is gone.

A placed effect is a full copy with a note of the version it came from. Studio lists what was changed in that copy, can put it back, and can move it to another version. Uses are updated only when somebody selects them. Copies that were changed locally are listed and start unselected. Uses on locked tracks cannot be selected. Removing an item leaves every copy as it is. Palettes, layered looks and sequences are copied without that note, so later versions do not reach them. Effects inside a layered look or sequence do keep it.

On a different light count, the volunteer chooses the same lap time or the same pace, and whether trails keep their length or scale. Each choice shows its result. They also choose how the trail ends and which end it starts from. A layered look or sequence asks what plays on each part of the new prop. Only parts with the same name are filled in. Nothing can be placed until every part has a choice. Layer lights move with their part and can be corrected. Fitting a saved sequence makes a second sequence.

The library belongs to one show. **My effects** is a separate list on this computer that every show can use, and effects files carry it to another one. Using a kept effect copies it into the show's library, so a show never depends on it. Palettes and sequences are not part of it. Field-wide effects cannot be saved. Studio does not suggest receiver substitutes for a look, so the approximation in the release decision below is still open. A show with saved items is format 3. Format 3 development builds made before 3D drop the library or refuse the show, and should not be used to resave it. See [how to verify 3D](#verify-milestone-3d).

**Release decision.** Permit design previews for unsupported effects with a visible limitation. Export only validated output. An accepted approximation retains its original draft and lists visible differences for the next volunteer.

## Phase 4 · Music, sequencing and rehearsal

**Traceability** — T01–T05, D01–D06, V01–V05, E01–E04, X01–X11, X14–X27. Follow [music to sequence](MUSIC-TO-SEQUENCE.md) and the [2026 volunteer exercise](UPDATED-2026.md).

| Milestone | Deliverable | Pass when |
|---|---|---|
| 4A · Map the recording | Recording identity, beat-one offset, tempo changes, phrases and fixed recording hits | After a tempo edit, a count-based phrase follows its beat and a fixed hit stays at 5:10. Explain any conflict. A rejected suggested landmark stays rejected when recalculating. |
| 4B · Author one minute | Independent part timelines with precise boundaries and music-aware revision | Recreate or document each difference in 4:35–5:35. Shorten only the first leg climb from 3.4 to 2.9 seconds. It settles at 4:37.900. The eye, shield, 4:45 change, 5:10 hit and later climb stay fixed. Undo restores the original. |
| 4C · Review the full production | Phrase coverage, group and formation checks, references and a volunteer run sheet | Account for all 33 scenes, three sync points, the 8:10.773 music endpoint and the 18:10.773 lighting stop. Label all substitutions. On a different design, show who is affected by a field effect or obscured by an overlay. |
| 4D · Rehearse and hand off | Offline pack, current A–D cue checks, simulated operator scenarios and rollback | Reopen the pack and compare its lighting with direct export. Rehearse missed, repeated, early and late corrections and Off. A successor identifies which behavior is simulated, which is programmed and which was observed. |

**4A scope.** A show has one music map. It holds the recording's identity, moments, phrases and rejected suggestions. A moment keeps either its time in the recording or its count. A phrase always keeps its counts. Rehearsal marks and cues stay separate, but a mark placed on a fixed hit stays with it.

A recording is recognized by its contents, so renaming the file changes nothing. Replacing it keeps the map and the first-beat offset, then asks whether it is the same performance.

Every tempo, meter-section or first-beat change is compared before it is applied. When a mapped moment or phrase is affected, **Review timing change** shows old and new times for the map, cues, clips, drill sets and the end of the show. Lights that start or end on a fixed hit stay on it unless the volunteer turns that off. A locked track, an overlap or a clip that would become too short is listed as a conflict. Drill sets always follow their counts. Assistant tempo drafts use the same rule.

Suggestions come only from changes in loudness. Studio does not claim to find downbeats, phrases or instruments. **Lands here** solves the tempo of one section from a count somebody heard.

Links between repeated phrases and a map shared by several shows are not included. A show with a map is format 3. Format 3 development builds made before 4A drop the map and should not be used to resave it. See [how to verify 4A](#verify-milestone-4a).

**4B scope.** A part of a split clip can change to other looks partway through. Each look starts its own clock, so the other parts, the clip's layers and its blend carry on. **Part timing** shows one row for each part across neighboring passages, with moments and phrases above them. A start or end can be typed as a time in the recording, dragged to a moment, nudged or set to the playhead. Parts that play the same thing at the same time move together unless the volunteer unlinks them.

A look that finished its travel or color change at its end still does after the end moves. The volunteer can keep the speed instead. The edge between two passages moves both of them. An edge on a fixed hit does not move here. A change that sits on a fixed hit stays there through a tempo edit.

Now and Draft play side by side on one clock. Studio lists each time that moved, says when an entry blend now shows a different look, and draws both versions to find which parts look different. **Apply** makes one undo step.

An effect can also keep level with a longer run. This lets the 17 lights behind the 2026 leg rise with the 33 in front. [The remaining differences from the 2026 program](CUSTOM-PROP-DESIGN.md#what-studio-recreates-today) are listed with the exercise.

Receivers can play later looks. In a show with only receiver effects, the whole split takes its events again each time a part changes. Receiver 0.3.0 gives a strip one start time, so a clip where two parts keep moving from different starts needs receiver 0.4.0, as custom effects, layers and blends do. The assistant can read later looks but cannot create or edit them. **Compare looks** and the Inspector change only the look a part starts with. Later looks make a show format 3. Format 3 development builds made before 4B drop them and should not be used to resave it. See [how to verify 4B](#verify-milestone-4b).

**4C scope.** **Project → Show review** goes through the show passage by passage. Passages are the phrases from the music map. Stretches between phrases are listed too. Without phrases, the rehearsal marks divide the show.

For each passage Studio lists what every prop shows and flags:

- props with no clip at all, as opposed to a clip that is meant to be black
- a clip covered by another, with the props and the exact times
- a field wipe or prism, with a picture of when it reaches each prop, and the props it misses because they are covered, have no position, have no prop or have marched elsewhere
- a formation with missing positions or two people less than a yard apart
- clips that receivers cannot play

A phrase can say what to look for and how it differs from the design. The director can agree to a difference. Rewording it clears the agreement. The notes go on the run sheet, with the recording time of each passage, and are not sent to the assistant. The review also says when the last light goes out and how that compares with the end of the music.

The review describes the exported show, so hidden and soloed tracks count. It does not judge whether a passage looks good, and it cannot tell that a difference exists unless somebody writes it down. A show with these notes is format 3. Format 3 development builds made before 4C refuse to open it. See [how to verify 4C](#verify-milestone-4c).

**4D scope.** **Project → Practice the remote** shows what happens around a chosen cue: one press for the whole show, a missed cue, a press with the lights early or late, a press at the wrong time, twice or on the wrong button, Stop, Play/Pause, a prop that loses the remote, and a press after the show. Each row gives the remote's display before and after, what the props show and how far the lights are from the band. **Try the buttons** runs the band and the lights on separate clocks, with the recording if there is one. A second prop can stop hearing the remote.

The simulation covers button timing, the clock updates sent ten times a second and what a prop does between them. `npm run check:receiver` runs the same scenarios through the unmodified loops of the remote and receiver programs. Radio range, delays on the air, batteries and reaction time are not simulated.

**Project → Handoff** keeps three kinds of evidence apart. *Programmed* comes from the project. *Simulated* comes from following the programs. *Observed* holds only field notes that people write. A field note carries the code of the lighting that was loaded, so it reads “other lighting” once the show changes. Problems stay open until somebody marks them solved.

**Compare with a file** reads a rehearsal ZIP or .lum without opening it. It lists what changed in the lighting, cue times, recording, timeline, tempo, marks, formations, people, notes and saved looks. The recording is compared by its contents, so a change in the music shows even when the receiver file matches. A ZIP whose project and show.bin disagree is refused. **Go back to this version** is one undo step and keeps the field notes. A version with another recording has to be opened instead.

The run sheet has two new pages. *Operator* lists each button, what it does and how to recover. *What is known* lists the three kinds of evidence with room for handwriting. It now says to load show.bin onto the remote as well, because the remote reads its cue times from there.

Studio does not record which version was approved, who may approve one, or what is installed on each prop at the time of a note. It cannot tell whether a field note is true. Field notes are not sent to the assistant. They are part of the .lum file and the ZIP, including any name in **Seen by**. A show with field notes is format 3. Format 3 development builds made before 4D drop them and should not be used to resave it. See [how to verify 4D](#verify-milestone-4d).

**Separate remote decision.** The historical program’s guarded corrections, current A–D jumps, sequential advance and ten dedicated buttons need distinct tests. Evaluate compatibility across the editor, export, remote and receiver before promising any additional mode. Keep unsupported mappings visible. Use [the historical rehearsal checks](UPDATED-2026.md#rehearsal-checks-for-operator-and-receivers).

## Phase 5 · External AI access and broader coverage

**Traceability** — A01–A03, P01–P08, R01–R07, D01–D06, E01–E04, H01–H04, X08–X16. Use the [earlier MCP sketch](AI-ACCESS.md) as a candidate interface. The phase numbers in that sketch describe steps inside the external access work.

| Milestone | Deliverable | Pass when |
|---|---|---|
| 5A · Read-only local pilot | Opt-in pairing to one desktop session, overview, bounded inspection and readiness | A local client sees the unsaved cue edit. With names withheld, inspect responses, errors and diagnostics for leaks. Opening another project, revoking the connection or closing Studio invalidates access. No provider, playback or USB operation starts on a read. |
| 5B · Reviewed proposals | Submit a draft, inspect status and request a permitted local preview | Repeat the Field Lights task using an external client. Compare with the built-in path. Retry, cancel, disconnect and deliver a late response. Only Studio can apply the edit. No stale or duplicate draft changes the project. |
| 5C · Expand by volunteer task | Evaluate the remaining inventory by workflow, including roster, drill, handoff and equipment review | Record each row as supported, partial, deferred or human-controlled with evidence. Demonstrate a 120-person review without silent truncation, reject a duplicate receiver ID and explain an unverified device. No automatic live cues, firmware writes or uploads. |

**5A scope.** **AI → Use your own AI app** lets one AI app on the same computer read the open show after a person allows it. It is off whenever Studio starts. Names and positions are separate choices. The [AI access page](AI-ACCESS.md#what-5a-does) lists the choices and limits. See [how to verify 5A](#verify-milestone-5a).

**5B scope.** An app can suggest a change once somebody turns on **Suggest changes**. The plan was to watch a volunteer use 5A first. No volunteer is available, so these choices rest on judgment and should be revisited after the first trial.

- A suggestion waits in **Draft from an AI app**, with the app's own sentence, Studio's list of changes and a comparison on one clock. **Apply changes** makes one undo step. The app has no way to apply, save or export.
- One draft waits at a time. A revision takes its place, and somebody reading the earlier one has to choose **Show the new draft** before they can apply anything.
- Any edit, undo or redo ends the wait. Studio does not try to fit an old draft to a changed show.
- Sending the same request again returns the same draft, even after somebody applied it.
- A waiting draft stays when the app closes, because command-line apps leave as soon as they have answered. It goes away on Disconnect or when another show opens.
- **Play previews** is a second choice. It covers only the waiting draft. Playing the show itself stays with a person.
- Drafts use the 12 existing operations. Clip timing, rosters, saved sequences and custom effects are not included.

The [AI access page](AI-ACCESS.md#what-5b-does) lists the rules. See [how to verify 5B](#verify-milestone-5b).

**Handoff scope.** A battery estimate needs measured equipment data. A failed prop needs an operator decision. Where evidence is missing, report unknowns and leave the task open. Do not turn every inventory row into a separate external tool.

## TODO · Windows installer and code signing

**Beta 18 is published.** The Windows installer and portable ZIP are unsigned. We’re waiting for [SignPath Foundation](https://signpath.org/) to respond to the code signing application.

### Completed in Beta 18

- [x] Use PicoLume icons and install per user without requesting administrator privileges.
- [x] Create a Start menu shortcut. Offer a desktop shortcut and an Open with entry for `.lum` shows.
- [x] Detect the WebView2 runtime and offer to install it if missing.
- [x] Show a privacy summary and [full policy link](https://picolume.com/studio/privacy/) during setup. Read the user’s update preference before scheduling any request.
- [x] Upgrade in place and retain the previous setup choices.
- [x] Remove only Studio’s installed files, shortcuts and registrations. Leave user files, settings and the WebView2 profile in place.
- [x] Build Studio once in [GitHub Actions](../.github/workflows/studio.yml) and package the same executable in the portable ZIP and [NSIS installer](../build/windows/installer/studio.nsi). Upload both packages with SHA-256 checksums.
- [x] Pass the [hosted Windows build](https://github.com/picolume/studio/actions/runs/51416098388). The [installer test](../test-installer.ps1) verified silent installation, a simulated upgrade, removal and preservation of a user file.
- [x] Publish the [Beta 18 prerelease](https://github.com/picolume/studio/releases/tag/v0.3.0-beta.18) and verify all 14 public files against the release kit. The [Windows download page](https://picolume.com/studio/#windows) recommends the installer, offers the portable ZIP and lists both checksums.

### Remaining Windows checks

- [ ] Run the [interactive installer checks](BETA.md#installer-checklist) on a clean standard Windows account. Include the missing-WebView2 prompt, shortcuts, Open with, update preferences and removal through Windows Settings.
- [ ] When the next installer is available, upgrade an actual Beta 18 installation. Verify that setup choices, projects, recovery copies and saved effects survive. Record the Windows version and results.

### When SignPath responds

- [ ] Record the decision and any requested follow-up. If more evidence is needed, provide the public release, build history and usage information we can verify.

**If approved**

- [ ] Configure the SignPath project, signing policy, release approver and GitHub Actions integration. Keep signing limited to approved release builds.
- [ ] Sign `PicoLumeStudio.exe` once and use that signed executable in both packages. Confirm whether SignPath can sign the NSIS uninstaller before embedding it. Sign the finished installer last.
- [ ] Update the README, [beta checklist](BETA.md) and [release script](../release-local.ps1) so the packaged documentation and `REVISION.txt` describe the signing status accurately.
- [ ] Verify the publisher and signatures on the installer, extracted and installed executables, and uninstaller if signed. Rerun the package and installer tests, then generate SHA-256 checksums from the final files.
- [ ] Publish the first signed build as a new release. Update the [code signing policy](https://picolume.com/studio/code-signing/), download page and release notes. Keep Beta 18 identified as unsigned.

**If declined**

- [ ] Continue distributing both unsigned packages through GitHub Releases and picolume.com with SHA-256 checksums and a clear Windows warning. Update the code signing policy to reflect the decision. No paid certificate or Microsoft Store distribution is planned.

## Verification and rollback for every release

1. **Code and data.** Run the frontend type check, Vitest, Go tests and vet. Compare current TypeScript fixture data and browser binary digests to the five reviewed fixtures. Verify Go matches. Investigate drift before accepting any new baseline.
2. **Desktop and web.** Rehearse open, edit, undo, save, recovery, reopen, export and offline pack. Test cancellation, unsupported features and switching documents while a draft is pending. Run the Windows packaging workflow and [clean-machine checklist](BETA.md) for release candidates.
3. **Physical output.** For playback changes, record the build, file, firmware, hardware profile, operator and result. Start with one identified receiver, then a small group and the full rig. Compare cues, brightness, intended darkness, late rejoin and stop. Retain the previous working application, project, firmware and binary as a matched rollback set.
4. **Volunteer evidence.** Record the prompt, behavior, interventions and remaining mismatches. An automated pass establishes software behavior. Approval for rehearsal requires a supervised run on the intended equipment.

## Verify milestones 1A–1D

Open **Project → Rehearsal briefing** on Field Lights. Select D and verify Energy on 18 props at 0:24. Close the briefing, move the Finale mark four beats later and reopen without saving. D should read 0:26. Undo and reopen to verify 0:24. The briefing also opens from **Rehearse**.

The [inspection tests](../frontend/src/state/inspection.test.ts) cover Field Lights, an empty project, Afterglow, unsaved edits, stale requests, drag previews, timing and privacy. The [editor query](../frontend/src/state/inspection.ts) reads the last committed edit and flags an active drag preview. The [summary](../frontend/src/core/inspection.ts) omits project labels, selected IDs and diagnostic prose by default. The local dialog uses the detailed view. [Export readiness](../frontend/src/core/compile.ts) is shared with export and rehearsal packaging. Provider prompts, file formats, firmware and MCP transport are unchanged.

From cue D at 0:24 choose **Draft a finale from cue D → Preview finale**. Select **Strips**, loop 22–32 seconds and press Play. Switch between **Original** and **Draft** during the blue chase. Check that the music continues through each switch and wraps at 0:32. Choose **Pause at 0:30.00**. The draft should show gold on props 1–3. Switch back to see Energy on all 18 at the same time. Turn off Loop and play to the end to check that all lights go dark.

Check the increase from 21 to 23 events and 2,932 to 3,036 bytes. Choose **Adjust finale**, increase the chase to 13 counts and verify that the 17-count draft exceeds the 16 available. Restore 12 counts, preview again and discard. The briefing should still show the original track and five clips, unchanged cues and Energy on all 18 props.

The [manual finale](../frontend/src/core/finale.ts) resolves the chosen cue and group from the committed show. It sends the same two operations as the [structured example](AI-ACCESS.md#worked-draft-for-field-lights) to the [shared planner](../frontend/src/core/proposals.ts). The [planner tests](../frontend/src/core/proposals.test.ts) compare those routes and the built-in reply parser, including exported bytes and preview priority.

Preview the defaults again and choose **Apply changes**. Verify the new top track, two clips and Blue and gold project sequence. One Undo restores 21 events and the original bytes. Redo restores the same 23-event edit. Save and reopen a copy to verify the sequence and soundtrack.

The [review handler](../frontend/src/state/review.ts) binds the frozen candidate to its document, revision and editing scope. Only the active preview can apply. A successful replacement supersedes the previous draft. Canceling a follow-up, receiving advice or encountering a planning error preserves the previous draft. Discard, Clear and closing the review invalidate pending work. Duplicate replies and repeat clicks cannot apply a second edit. The [review tests](../frontend/src/state/review.test.ts) exercise the same handler as both dialogs. The [archive tests](../frontend/src/platform/webFiles.test.ts) cover the accepted finale with audio.

The [comparison](../frontend/src/ui/ProposalPreview.tsx) copies an active editor loop or starts up to two seconds before the change. Both versions use one [local clock](../frontend/src/state/audio.ts) and the recording’s offset. Each show resolves its own tempo at that same elapsed time, including when an assistant draft changes tempo. A missing recording gives a labeled silent preview.

The [dialog tests](../frontend/src/ui/review.test.ts) click the real controls in a simulated browser document. They cover discard, a conflicting dialog, application at cue D and an assistant response arriving after a project switch. They compare the strip renderer’s LED samples with each isolated show and check audio source reuse, looping, silent playback and cleanup. They simulate the provider, Web Audio and canvas drawing calls. The first volunteer trial above remains open.

## Verify milestone 2A

Open **Project → Prop designer → New plan**. Draw a route, leave the count, type and color order at **Unknown** and choose **Save plan**. Save the show under a new name and reopen it. The plan should still list all three as needed. **Export** should still report 21 events and 2,932 bytes for Field Lights and note that the plan is not in show.bin.

Enter 48 LEDs, a type and a color order, then choose **Create profile from plan**. Save the profile. The plan remains and existing prop assignments are unchanged. Delete the plan and save again to return the file to format 2.

The [plan tests](../frontend/src/core/plans.test.ts) cover the format 2 upgrade, identical receiver bytes, refused files and unresolved values. The [designer tests](../frontend/src/ui/propDesigner.test.ts) click the real controls. The [archive tests](../frontend/src/platform/webFiles.test.ts) save, reopen and pack a planned show with its music. The [desktop tests](../app_recovery_test.go) check saving, recovery, the backup of the format 2 original and a refused file.

## Verify milestone 2B

1. Choose **New plan**. Enter 36 in **Next section** and choose **Up**. Enter 24 and choose **Right**, then 36 and **Down**. Choose **Finish**. The path should read 96 in with an unknown LED count.
2. Select the 24 inch section and enter 26 for **Length**. The right leg should move over and stay 36 inches.
3. Select the last corner and choose **Fix in place**. Change the 26 inch section again. Studio should refuse, keep the drawing and offer to release corner 4.
4. Drag the purple handle to curve the top. Its locked length should not change. Undo should restore each step.
5. Choose **Trace a photo or drawing**, then **Set scale**. Click two points and enter the distance between them. Trace over the picture, then choose **Remove picture**. Save the plan and the show, then reopen it. The drawing should be unchanged and the file should contain no picture.

The [geometry tests](../frontend/src/core/drawing.test.ts) cover typed lengths, locks, curves, closed shapes, mirroring and a long run of random edits that must never break a lock. The [plan tests](../frontend/src/core/plans.test.ts) cover the upgrade from 2A and refused files. The [designer tests](../frontend/src/ui/propDesigner.test.ts) click the real controls and check that a picture never reaches the saved show.

## Verify milestone 2C

1. Draw the 36 × 24 × 36 inch route from 2B, then choose **Lights → Place lights**. Enter 2 for **Spacing** and 1 for both **First light at** and **Keep clear at end**. Studio should predict 48 lights: 1–18, 19–30 and 31–48.
2. Choose **Shape**, select the 24 inch section and enter 26. Studio should predict 49 lights and report that light 31 moved to Section 2. Undo.
3. Choose **Lights**, enter 48 for **Counted lights** and widen the section again. The count should stay at 48, with 3 inches left over and light 31 flagged. **Keep** accepts the move.
4. Return the section to 24 inches and choose **Keep**. Enter 31 for **Find light** and choose **Record position**. Widen the section to 26 again. Light 31 should stay on Section 3, and Studio should report that lights 1 and 31 are 62 inches apart instead of 60.
5. Make a plan with the six 2026 runs: 33, 17, 27 dark, 63, 5 dark and 20 lights. Enter 1, 34, 51, 78, 140 and 145 for **First number**. Studio should report that the fourth run reaches 140. Change its count to 62. The review should read 164 lights, 132 active and 32 kept dark.
6. Choose **Use 164 as the LED count**, then **Use one part per run**. Fill in the LED type and color order and choose **Create profile from plan**. Assign the profile and check the shape under **Strips**. Runs without a drawn path have no lights in the picture.

The [light map tests](../frontend/src/core/installation.test.ts) cover the numbers above, the 17-light corner, measured positions, and splitting, joining and reversing sections. The [plan tests](../frontend/src/core/plans.test.ts) cover the upgrade from 2B, refused files and unchanged receiver bytes. The [designer tests](../frontend/src/ui/propDesigner.test.ts) click the real controls.

## Verify milestone 2D

1. Map the 48-light arch from 2C and choose **Motion**. It should start on **Level sweep** and **Up**. Move **Motion time** to count 2. Lights 9–10 and 39–40 should be lit. At count 4 the whole top should light together with 18 and 31.
2. Change **Motion** to **Follow a path** and move the time again. The spark should cross the top one light at a time and go down the right side.
3. Click the two uprights on the drawing. Studio should report 36 lights selected and 12 left out. Choose **Start each at the bottom** and save the selection as Uprights.
4. Choose **All active lights**. Add 15 to 18 and 34 to 31, then save them as Tips. Select Uprights and Tips together. The count should still be 36. Delete Tips and check that Uprights is unchanged.
5. Open the 2026 plan from 2C. Click both leg sections, choose **Start each at the bottom** and save the selection as Leg. It should list 1 / 50 first, 17 / 42 in the middle and 33 / 34 last.
6. On the real prop, light those pairs. Choose **Checked on the real prop** only if they match. This step is still open.

The [motion tests](../frontend/src/core/motion.test.ts) cover every row of the [arch table](ANIMATION-PARTS.md#prove-what-up-means-on-the-arch), the 2026 climb, shared lights, jumps, endings and dark runs. The [plan tests](../frontend/src/core/plans.test.ts) cover the upgrade from 2C and unchanged receiver bytes. The [designer tests](../frontend/src/ui/propDesigner.test.ts) click the real controls.

## Verify the phase 2 failure drill

1. Open **Prism Wings.lum**, made with `npm run samples -- --designer`, and choose **Prop designer**. Choose **Duplicate**, enter 48 for the LED count and pick **Trio 1** under **Assign on save**. Choose **Save profile**. Studio should list 6 split clips made for 164 LEDs on props P01–P03, the saved sequence Prism flight and 15 performers who keep their hardware.
2. Choose **Cancel**. The design should still be open. Close and discard it, then check that all 18 props still use the original build and that there is nothing to undo.
3. Repeat step 1 and choose **Save without assigning**. The new profile should exist with no props on it.
4. Open the original profile, choose **Reverse path** and **Save profile**. Studio should say that LED 1 is at the opposite end and list the clips that start from there. Cancel.
5. In **Roster & hardware**, set P01 to the 48-light profile. The same review should appear for that one prop. Choose **Change hardware**. **Export** should be blocked until the clips are fixed.
6. Open **Effects → Sequences → Prism flight**. The strip should show 164 lights, and Studio should hide the prop shape instead of guessing where they sit. Close it and undo once. P01 should be back on the original build and the show ready to export.
7. On the real prop, run a light test on the shorter or reversed build and compare the first and last lights with the designer. This step is still open.

The [comparison tests](../frontend/src/core/assignment.test.ts) check the unresolved props against the compiler, all six preset routes in both directions, shared edits and removed hardware. The [review tests](../frontend/src/ui/assignmentReview.test.ts) click the real controls and check that a mapped light sits in the same place in the designer, sequence preview and light test, forward and reversed.

## Verify milestone 3A

1. Open **Prism Wings.lum**, made with `npm run samples -- --designer`. Choose **Effects → Sequences → New sequence → Use prop profile → Continue**. Select the left wing and enter 62 for **Last LED**.
2. Set **Effect** to **Custom effect** and **Start over from** to **Soft ribbon**. Studio should show a 4.34-second lap, 70 ms per light on 62 lights and one head light with nine trailing lights. The levels behind the head should read 100, 91, 83 and so on, down to 22 percent, then 5 for the other lights.
3. Change **Trail behind the head** to 4. The change list should name only the trail. Play the preview. The lap, the head and the other parts should look the same as before.
4. Set **End of trail** to 21.6%. Hover over the level bars. They should match the shorter trail in the [walkthrough](EFFECTS-DESIGNER.md#head-trail-and-brightness), 255, 205, 155, 105 and 55, then 12.
5. Click a light on the strip. Studio should name its color, its place behind the head, both levels and the hardware limit. Choose **Put back**. The nine-light trail should return.
6. Name and place the sequence. The clip has a dashed edge, the field shows the effect and export is blocked with the effect's name. Undo once. The show should be ready to export again.
7. Ask a volunteer who has not seen the controls to shorten only the trail and explain what stayed the same. This step is still open.

The [effect tests](../frontend/src/core/customEffect.test.ts) compare both trails with the written levels, sample every part each 10 ms for two laps, and check the 5:15.500 and 5:16 head positions, the wrap at 139, color placement, tempo changes, refused files and blocked export. They use the reported 2026 addresses, not a real prop. The [editor tests](../frontend/src/ui/effectDesigner.test.ts) click the real controls.

## Verify milestone 3B

1. Set up the 5:10 hit and the 5:15 drive on one track with the [stationary bands](UPDATED-2026-SCENES.md#scene-19--a-complete-studio-recipe) and the [A or B shield](EFFECTS-DESIGNER.md#head-trail-and-brightness). In **Prop designer**, set **Lights kept dark** to 51–77, 140–144.
2. Select the drive clip and set **Starts with** to **Crossfade** for 1 second. Move the playhead half a second into it and choose **Explain a light**. Enter 83. Studio should show the outgoing purple, the incoming color two lights behind the head at 82.7%, a 50% crossfade, the result and the hardware limit. For A the incoming color is lime and the result is about `#61696E` before the limit.
3. Play from before the hit, then jump straight to the same instant. Light 83 should read the same. At the end of the blend the head should be at 92.
4. Choose **Add layer**. Set **Lights** to 83–89, color it gold and show it for 0.3 seconds, 5 seconds after the clip starts. Lights 82 and 90 should not change. When the accent ends, the shield should be where it would have been without it.
5. Hide the layer, then isolate it. Studio should say that the show still uses it. Turn off **In the show** and the export message about the layer should go away.
6. Add a second layer over the whole strip in white. Lights 51–77 and 140–144 should stay black.
7. Split the clip during the accent. The rest of the accent should play in the second half, and the second half should not crossfade again.
8. Ask a volunteer to explain light 83 during the transition and to add and remove the accent. This step is still open.

The [layer tests](../frontend/src/core/layers.test.ts) compare eight lights at 5:15.500 and 5:16 with colors recorded from the historical program, within two levels of 255 for its rounding. They also check seeking in any order, protected lights, every rule, tempo changes, saved files and blocked export. The [editor tests](../frontend/src/ui/effectDesigner.test.ts) click the real controls.

## Verify milestone 3C

1. Start from the 5:10 hit, 5:15 drive and 5:35 change used [for 3B](#verify-milestone-3b), with a three-second crossfade into the last one. Add the recording if you have it.
2. Select the drive clip and the Shield part, then choose **Compare looks for Shield**. The passage should be 308 to 338 seconds.
3. Add a copy of the look in the show, **Soft ribbon** and **Rising light**. They become A, B and C. Each card should say **Fits the receiver** and show the same time.
4. Play, and switch between all of them and between Prop, Field and Lights. The music should never restart or skip. The hit before 5:15, the eye, the leg and the dark lights should look the same in every option.
5. Select B and choose **Revise**. In B2, take **Color edges** from A. Set **Edges over time** to change to 100% at 2 seconds, taking 1 second. Set the trail to 4. The list should show only the edges and the trail. B should not change, and the lap should still take 4.34 seconds.
6. Add **Meteor**. Read the reasons on its card. The pulse and the crossfades in this clip still only preview, so it cannot fit until those change. On a clip without them, Meteor should say **Fits the receiver** and count its events.
7. Watch 5:35 to 5:38 in B2. Its shield should fade out under the gold eye.
8. Discard C and bring it back. Close the window and open it again. The options should still be there.
9. Choose **Use B2**, then undo once. The show should match the original exactly.
10. In the desktop app, ask for a shorter tail on B. The reply should add a new option and leave B alone.
11. Ask a volunteer to choose one of the looks and explain what they heard that influenced the choice. This step is still open.

The [comparison tests](../frontend/src/core/looks.test.ts) check that only lights 78 to 139 change between 5:15 and 5:38, that revisions leave their source alone, and that invalid assistant looks are refused. The [window tests](../frontend/src/ui/compareLooks.test.ts) switch looks and views during playback and confirm that the recording starts once.

## Verify milestone 5A

Use the desktop app and an AI app that supports local MCP servers.

1. Choose **AI → Use your own AI app**. Under **Add Studio to your AI app**, pick the app, follow the steps and restart it.
2. Before turning access on, ask the AI app about the show. It says that Studio is closed or not open to AI apps.
3. Choose **Turn on** and ask again. Studio names the app and waits. Choose **Allow**.
4. Ask when cue D is. Move cue D without saving and ask again. The new time comes back as an unsaved change.
5. Ask for the performers' names with **Names** off. The app only has numbers. Turn **Names** on and ask again.
6. Open another show. The connection ends and Studio says so. **Names** is off again.
7. Turn access on again and choose **Do not allow** when asked. Access turns off.

`npx vitest run src/core/access.test.ts src/state/access.test.ts` and `go test ./internal/access` cover the same rules. `PicoLumeStudio.exe --self-test` runs steps 2, 3, 4 and 6 in the desktop app.

**Trial with Codex, December 22, 2026.** Codex CLI 0.153.4 went through steps 2 to 7 on Field Lights in a build of the desktop app. No volunteer took part. An assistant clicked the controls in Studio, so this says nothing about whether the question is clear to a person. Codex gave the right time for cue D before and after an unsaved move, and it did not claim that any prop had been checked. The trial found three problems, since fixed. **Names** stayed on for the next show. Studio asked about “codex-mcp-client” instead of “Codex”. With **Names** off, Codex said that Studio never shares names. Positions were not tried.

## Verify milestone 5B

Use the desktop app and an AI app set up [for 5A](#verify-milestone-5a). Open Field Lights.

1. Connect the AI app with **Suggest changes** off. Ask it to make the first trio blue and then gold from cue D. It says that you have not allowed suggestions.
2. Turn on **Suggest changes** and ask again. **Draft from an AI app** opens. It lists a new top track, a chase and a solid, a saved sequence and 21 → 23 events.
3. Choose **Strips**, play and switch between **Original** and **Draft**. Only props 1–3 change.
4. Ask the app to make the blue darker, and leave the window open. Studio says that the draft was replaced. **Apply changes** is gone until you choose **Show the new draft**.
5. Choose **Decide later**. The orange sparkle at the top opens the draft again. Choose **Decline** and ask the app what happened.
6. Ask for the change once more and move cue D before deciding. The draft no longer fits, and the app has to read the show again.
7. Ask again and choose **Apply changes**. Undo once. The show matches the original. The app may say that the change was applied, but not that it was saved.
8. Turn on **Play previews** and ask the app to play a new draft from cue D. Pause it. Close the window and open the draft again. It stays quiet.
9. Leave a draft waiting and open another show. The draft is gone.
10. Ask a volunteer to do steps 2, 3 and 7. Ask what was suggested, what was applied and what was saved. This step is still open.

`npx vitest run src/core/appDraft.test.ts src/state/appDrafts.test.ts src/ui/appDraft.test.ts` and `go test ./internal/access` cover the same rules. The first file compares the finale with the built-in route byte for byte, runs every example that the app is given and looks for private words in answers and refusals. `PicoLumeStudio.exe --self-test` goes through a refusal, a draft, a preview, Apply, a retry and Undo in the desktop app with the real helper.

## Verify milestone 4D

1. Open Field Lights and choose **Project → Practice the remote**. Choose cue C and **Miss C when the lights are behind**. The lights reach C 2 seconds after the band and stay behind.
2. Open **Press C twice**. The second press starts the cue again and leaves the lights a second behind.
3. Open **Press Stop during the show**. Every prop goes dark. Play/Pause then starts from the beginning, not from where it stopped.
4. Choose **Try the buttons**, begin 10 seconds before C with the lights 2 seconds behind, and press C when you hear it. Studio says how far off you were.
5. Turn on **Cannot hear the remote** and press **Stop**. That prop stays lit. Turn it off again. The prop goes dark.
6. Save a rehearsal ZIP. Change one clip's color and move cue D. Open **Project → Handoff**, choose **Compare with a file** and pick the ZIP. It names the stretch of lighting and the old and new time of D. The other rows read “Same”.
7. Choose **Go back to this version**. Compare again. The show matches the ZIP. Undo brings your changes back.
8. Write a field note. Change a color. The note now says that it was seen with other lighting.
9. Give the ZIP to somebody else. Ask which parts of the run sheet are programmed, simulated and observed.

`npx vitest run src/core/remote.test.ts src/core/handoff.test.ts src/ui/handoff.test.ts` covers steps 1 to 8 on the 2026 show. With the firmware checkout and the 2026 sketch available, `npm run check:receiver` compares 45 operator runs with the two programs at about 4,600 moments.

A physical rollback also needs the show.bin from the earlier ZIP on every receiver and on the remote. Studio cannot confirm that from a file.

## Verify milestone 4C

1. Open Field Lights and choose **Project → Show review**. It has four passages, one for each rehearsal mark.
2. Open **Sweep**. The picture shows the wipe leaving the center at 0:17.250 and reaching the outside last. Hover over a dot for its time.
3. Close the review. Add a group of four props and a track for it at the top. Place a red Solid over part of the wipe. Return to the review. It names the props that show Solid instead, and when.
4. Delete a clip. The passage reads “No clip lights All props”. Put a black Solid there. The warning goes away and the passage reads “Blackout”.
5. Choose **Make it a phrase**. Write what to look for and a difference, then tick **The director agrees to this difference**. Reword the difference. The tick clears.
6. Choose **Export → Preview rehearsal ZIP**. The run sheet has a Passages page with your notes.

`npx vitest run src/core/review.test.ts src/ui/showReview.test.ts` covers these steps. The first file also checks the [2026 show](../frontend/src/core/production.fixture.ts): 33 scenes with no gap between them, the sync points at 3:18, 5:10 and 7:54, music that ends at 8:10.773, lights that stop at 18:10.773, and a note on every scene that needs a substitute.

With the 2026 sketch available, `npm run check:receiver` draws both versions of that show at about 7,700 moments. The version with Studio's own looks is compared with the original program. The version with receiver effects runs through the receiver's own code and is compared with Studio's preview.

## Verify milestone 4B

Use a show with a leg that climbs once in 3.4 seconds from 4:35 and then turns steady green, beside a moving shield and a pulsing eye.

1. Select the clip at 4:35, choose the leg under **Strip part**, then **Part timing**. Choose the climb in the leg's row. It ends at 4:38.400.
2. Set **Lasts** to 2.9. It ends at 4:37.900. If the return side plays the same climb, it moves too.
3. Read **What changes**. It gives the old and new times, says that the last 0.1 s of the entry blend now shows the steady green, and finds no difference in the shield or eye.
4. Move the preview to 4:37.950. Draft has a green leg while Now is still climbing. The shield and eye match.
5. Apply. The 4:45 change, the 5:10 hit and the later climb have not moved. One undo restores the original.
6. Mark a fixed hit at 5:10. Open the passage before it and try to end it sooner. Studio names the hit and changes nothing.

`npx vitest run src/core/partTiming.test.ts src/ui/partTiming.test.ts` covers these steps. With the 2026 sketch available, `npm run check:receiver` compares the whole minute with the original program every 20 ms.

## Verify milestone 4A

Use a show with a recording that has a clear hit at 5:10, and lights that start on it.

1. Open **Soundtrack**. Choose **Beat one is at the playhead** on the first downbeat, then turn on **Count clicks** and listen.
2. Mark the hit at 5:10. It reads “Keeps its time”. If your tap was early or late, **Move to the sound** offers a correction. Use the headphones button to hear two seconds before it.
3. Add a phrase that ends on the hit.
4. Reject one suggested moment.
5. In **Show settings**, change the tempo of the section before the hit. The review lists the hit at 5:10.000, the phrase's old and new times and the gap between them under “These no longer line up”.
6. Cancel. Nothing changes. Repeat and apply. The hit and the edge of the lights on it stay at 5:10.000. The phrase keeps its counts. One undo restores the original.
7. Open **Soundtrack** again and choose **Find more**. The rejected moment stays away until you choose **Suggest again**.
8. Replace the recording. Studio says how its length differs and asks whether it is the same performance. Choosing “Different” flags each moment until you confirm it.

`npx vitest run src/core/music.test.ts src/ui/musicMap.test.ts` covers these steps with generated sound.

## Verify milestone 3D

1. Place a clip with a 62-light Shield part and set that part to the Soft ribbon custom effect. Choose **Save effect**, then **Save to this show**. The clip looks the same and reads “version 1 · as saved”.
2. Use the saved look on a second clip. Set its trail to 4. Only that clip changes, and the Inspector lists the difference. **Back to saved** restores it.
3. Set the trail to 4 again and save. The button offers version 2. The first clip still has nine trailing lights.
4. Open **Effects** and the details of **Soft ribbon**. Update the first clip to version 2. Undo restores it.
5. Assign a profile with a 31-light Shield, save the show and reopen it. Soft ribbon still opens, with both versions.
6. Select a clip on the 31-light part and choose **Compare looks**. Add Soft ribbon with the same lap time and again with the same pace. They read 4.34 seconds at 140 ms per light and 2.17 seconds at 70 ms per light.
7. Save a clip with several parts as one look. Place it on the new prop. **Place** stays off until each part has a choice.
8. Remove Soft ribbon from the library. Every placed clip stays the same.

`npx vitest run src/core/library.test.ts src/ui/savedLooks.test.ts` covers these steps with simulated lights.
