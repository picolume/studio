# PicoLume Studio feature map for AI access

**Inventory 1** · [Discovery guide](DISCOVERY.md) · [AI tasks](AI-CAPABILITIES.md) · [Gaps](STUDIO-GAPS.md) · [Access requirements](AI-REQUIREMENTS.md) · [Music exercise](MUSIC-TO-SEQUENCE.md)

Baseline **0.3.0-beta.15** at `7d776b7`. The designer is the only Studio user so far. These are capabilities identified from the application and source, with no volunteer or field validation. The [season workflow](DISCOVERY.md) separates expectations from current behavior.

**Reading the tables.** The middle column lists the actions that both kinds of AI can propose today, the chat in Studio and an outside app. Operation names such as `lighting` identify edits it can propose for review. “Context” means information the assistant can receive, depending on scope. “Manual” means a person uses Studio for the action. The right column is the original proposal for an external assistant. Four read tools and three for drafts exist. [AI-ACCESS.md](AI-ACCESS.md#what-5a-does) lists what they return, and [AI-COVERAGE.md](AI-COVERAGE.md) gives the status of every row.

| Access | What the external assistant could do |
|---|---|
| Read | Answer from a permitted snapshot, with no project or playback changes. |
| Draft | Prepare a validated change. A volunteer previews and applies it as one undoable edit. |
| Preview | Control local navigation or simulation with permission. No receiver output. |
| Review | Prepare a request that Studio completes through its own file, import or device dialog. |
| Manual | Explain the steps. The operator retains the controls. |

## Projects and workspace

| ID and Studio feature | Built-in AI today | Proposed access and boundary |
|---|---|---|
| P01 · New show, 18-prop starter, light check and full band demo | Manual | Review a new workspace with roster size, section count, BPM and length. Preserve unsaved-change prompts. |
| P02 · Open a .lum, legacy project or rehearsal ZIP, including Windows launch files | Manual | Review a user-picked file. Preserve legacy conversion and pack verification before switching shows. |
| P03 · Import report and conversion notices | Manual | Read a filtered summary of missing music, omitted effects and position changes. |
| P04 · Show name, length and timing | Context for length, `extend` only increases it | Draft rename or resize. List clips, sets and marks affected by shortening. |
| P05 · Save, Save as and external-change detection | Manual | Review the destination inside Studio. Keep overwrite, legacy and changed-file checks. |
| P06 · Recent files, autosaved sessions, previous saves, restore and clear history | Manual | Manual. Explain how to restore a copy without listing paths or other projects. |
| P07 · Undo, redo, dirty state and selection | Context for selection, Apply creates one history entry | Read status and selection. Keep undo and redo manual so an agent cannot undo someone else's edit. |
| P08 · Sequence, Formation and Rehearse modes, shortcuts and Studio guide | Manual | Preview a requested mode or open relevant help. Keep window sizing and panel layout local. |

Sources include [project menu](../frontend/src/main.tsx), [dialogs](../frontend/src/ui/Dialogs.tsx), [commands](../frontend/src/state/commands.ts), [history](../frontend/src/state/store.ts), [open and conversion](../frontend/src/core/openFile.ts), [recovery](../frontend/src/state/recovery.ts) and [desktop saves](../app.go).

## Music, timing and rehearsal marks

| ID and Studio feature | Built-in AI today | Proposed access and boundary |
|---|---|---|
| T01 · Add, replace or remove a soundtrack, decode and display waveform | Context for sampled peaks | Read readiness and duration. Review local file selection or removal. Keep recordings local. |
| T02 · Estimate BPM, tap tempo, align beat one, set offset and fit length to music | `tempo` can set a BPM. Alignment is manual | Read estimate and offset. Draft alignment and fit with old and new duration. Ask the musician to verify the downbeat. |
| T03 · Tempo map and meter changes | `tempo`, `deleteTempo` | Draft add, change or remove. Show resulting cue times and preserve count positions. |
| T04 · Add, rename, move or delete rehearsal marks | `marker`, `editMarker`, `deleteMarker` | Draft mark edits with linked cues and resulting loop boundaries. |
| T05 · Assign or clear remote slots A–D | `marker`, `cue` | Read all four slots, including empty ones. Draft changes showing the former and new mark. No remote commands. |
| T06 · Mark moments and phrases, answer suggestions and check a replaced recording | `phrase`, `deletePhrase`, `moment`, `deleteMoment`. Checking by ear is manual | Read what each moment keeps and whether it was checked with this recording. Draft moments for a listener to confirm. |
| T07 · Review a tempo or first-beat change against the music map | `tempo` keeps fixed hits and lists it | Read old and new times and conflicts before drafting. |
| T08 · Insert or remove time, moving clips, marks, cues, drill, tempo and the music map together and cutting the recording to match | Manual | Manual. It can cut the recording, and only a person can hear whether the join works. |

Sources include [project settings](../frontend/src/ui/Dialogs.tsx), [the soundtrack window](../frontend/src/ui/MusicMap.tsx), [the music map](../frontend/src/core/music.ts), [suggestions](../frontend/src/core/landmarks.ts), [pulse analysis](../frontend/src/core/pulse.ts), [tempo map](../frontend/src/core/tempo.ts) and [audio state](../frontend/src/state/audio.ts).

## People, targeting and hardware design

| ID and Studio feature | Built-in AI today | Proposed access and boundary |
|---|---|---|
| R01 · Find, filter, add, rename and remove performers | `performer`, `editPerformer`, `removePerformers` | Read counts first. Draft edits with group and drill consequences. |
| R02 · Sections, colors and bulk section assignment | `section`, `deleteSection`, `editPerformer` | Draft membership and section edits. Preserve the distinction between a section and a lighting group. |
| R03 · Overlapping groups, groups from sections, field selection and track dependencies | `group`, `editGroup`, `deleteGroup`, `groupSections` | Draft create, sync, rename, recolor, edit members or remove. List tracks using the group. |
| R04 · Assign receiver numbers individually or in order, clear IDs and find conflicts | `editPerformer`, `numberProps` | Draft a before/after assignment table, including displaced assignments. Never treat project edits as changing a board's physical number. |
| R05 · Create, edit, assign and delete hardware profiles | `prop`, `editProp`, `deleteProp`, `giveProp` | Draft LED count, chipset, color order, brightness cap and assignment changes. Show all affected props. |
| R06 · Prop designer routes, mirror, point editing, strip parts, test chase and assign on save | `prop`, `editProp`, `layout`, `plan`, `deletePlan`, `propFromPlan`, `fitParts` | Draft the design with LED totals and affected groups. Preview wiring order locally. Existing clips and templates own separate layouts. |
| R07 · Save, reuse or remove a local library copy | Manual | Review a selected copy. Keep device-local library management separate from project profiles. |

Sources include [roster rules](../frontend/src/core/roster.ts), [roster editor](../frontend/src/ui/RosterEditor.tsx), [prop designer](../frontend/src/ui/PropDesigner.tsx) and [route presets](../frontend/src/core/props.ts).

## Tracks, lighting and reusable sequences

| ID and Studio feature | Built-in AI today | Proposed access and boundary |
|---|---|---|
| L01 · Add, rename, retarget, reorder or remove a track | `track`, `editTrack`, `deleteTrack` | Draft changes. Identify clips removed and lower tracks that will be covered. |
| L02 · Lock, hide and solo | `editTrack` for hide and solo. Locks are manual | Read flags. Keep unlocking manual. Draft hide or solo changes because the flags persist in the show even though they affect preview only. |
| L03 · Browse, search and insert an effect at a beat | `lighting` places one or more steps | Read supported controls from the effect catalog. Draft placements with explicit track, start and length. |
| L04 · Inspector, change effect or part, colors, speed, width, direction, reverse and reset | `relight`, `recolor`, `layer`, `editLayer`, `deleteLayer`, `blend` | Draft changes with the parameters and keyframes that would be reset. Preserve timing. |
| L05 · Select, move, trim, nudge, split, duplicate, cut, copy, paste, delete and batch recolor | `clip`, `splitClip`, `copy`, `clear`, `deleteClip`, `recolor` | Draft explicit clip edits by ID. Keep the system clipboard private. Respect locks, bounds and snap choices. |
| L06 · Custom sequence start, step order and duration, duplicate, remove, loop and scrub | `lighting` builds ordered steps | Draft steps on an identified track. Preview one pass using the target profile. |
| L07 · Save, edit, reuse and remove sequence templates | `lighting` with `saveAs`, `editSequence`, `deleteSequence` | Draft template-only edits too. Existing placements stay independent. Saving a template does not save the .lum file. |
| L08 · Place repeated sequences and replace overlaps | `lighting` and `place` support repeats | Draft an exact replacement span. Report split clips, restarted tails and the resulting event count. |
| L09 · Entire strip, split, merge, name or resize parts, start from a profile | `lighting` with parts, `fitParts` | Draft part boundaries from the data input. Check every targeted LED count and preserve a consistent layout across steps. |
| L10 · Animation presets, custom keys, curves and clearing keys | `lighting` and `relight` accept presets or keys | Draft native strip animation. Validate endpoints, supported parameters, key count and repeat cost. |
| L11 · Field-aware and beat-aware effects | `lighting` can place compiled effects | Read position bands and event cost. Draft changes after checking formations and tempo, then recompile. |
| L12 · Part timing. Change when one part starts, settles or moves on | `later`, `editLater`, `deleteLater` | Read each part's looks with their times. Draft a move with the parts it affects, any fixed hit and the change to the entry blend. |

The [effect catalog](../frontend/src/core/effects.ts) contains 16 native effects including Solid, Flash, Strobe, Breathe, Heartbeat, Alternate, Chase, Wipe, Scanner, Meteor, Rainbow, Rainbow Hold, Energy, Sparkle, Glitch and Fire. Prism, Field Wipe and Beat Pulse compile into receiver events. Use the catalog and [schema](../frontend/src/core/schema.ts) to determine eligible controls, strip parts, templates and keys.

Sources include [timeline](../frontend/src/ui/Timeline.tsx), [inspector](../frontend/src/ui/Inspector.tsx), [clipboard and split](../frontend/src/ui/session.ts), [sequence editor](../frontend/src/ui/SequenceEditor.tsx), [placement](../frontend/src/core/sequences.ts), [parts](../frontend/src/core/segments.ts) and [animation](../frontend/src/core/animation.ts).

## Formation and drill

| ID and Studio feature | Built-in AI today | Proposed access and boundary |
|---|---|---|
| D01 · Create a set from previous, copied, current or preset positions | `formation`, `arrange` | Draft an arrival with its source and incoming move. Flag occupied beats, replacements, shortened moves and extensions. |
| D02 · Name, retime, navigate or remove sets | `editSet`, `deleteSet`, `move` | Draft explicit set edits by ID. Distinguish moving an arrival from changing its duration. |
| D03 · Select performers, drag together, nudge and enter exact coordinates | `arrange` places many people at once, `position` places one | Draft positions in yards. List new sets and any missing positions. Support batches for large ensembles. |
| D04 · Set move duration in counts or seconds and preview the transition | `move` or `formation`, context includes longest moves | Read distance and available time. Draft timing within the preceding gap. Preview through arrival. A director evaluates whether the move works on the field. |
| D05 · Import coordinate sheets, CSV or TSV, choose start measure, match labels and preview | Manual | Review parsed rows, unmatched labels, new performers and skipped lines. Import replaces the drill and can extend the show. Flag new performers needing hardware. |
| D06 · Generate with AI inside New Drill Set | Restricted `formation` and `position` flow | Draft only the requested set. Studio owns its name, beat, duration and any extension. |

Sources include [set editor](../frontend/src/ui/NewDrillSet.tsx), [timeline](../frontend/src/ui/DrillTimeline.tsx), [transitions](../frontend/src/ui/Transition.tsx), [insertion rules](../frontend/src/core/drillEdit.ts), [shapes](../frontend/src/core/studio.ts) and [drill import](../frontend/src/core/drillImport.ts).

## Playback and handoff

| ID and Studio feature | Built-in AI today | Proposed access and boundary |
|---|---|---|
| V01 · Scrub, seek, play, pause, jump to marks, loop a section and control local sound | Context for playhead | Preview with explicit local control. Preserve volume and mute. Stop on user interruption. |
| V02 · Rehearse mode, cue list, current measure and count, loop on cue | Context for marks and cue bindings | Read the cue sheet. Preview from a named mark to the next mark or end. |
| V03 · Stadium, Overhead and LED strips, labels, grid, glow, zoom, pan and full view | Proposal preview has three cameras | Preview framing and labels. Restore the operator's view on exit. |
| V04 · Inspect a lit performer, active clip or strip at a time | Context for clips and positions | Read the winning track and clip for a performer and beat. Explain preview and exported lighting separately. |
| V05 · Offline player, .lum or rehearsal ZIP, reduced speed and section loops | Manual | Manual. Provide a player walkthrough. It runs separately from the editor and cannot deploy a show. |
| V06 · Export an MP4 video of the show, a passage or the loop, with music, camera and count captions | Manual | Manual. Only a person chooses where a file goes. The video is a simulation and proves nothing about a prop. |

Sources include [stage](../frontend/src/ui/Stage.tsx), [simulation](../frontend/src/core/render.ts), [rehearsal controls](../frontend/src/ui/Modes.tsx) and [standalone player](../frontend/src/player/player.ts).

## Checks, packaging and receivers

| ID and Studio feature | Built-in AI today | Proposed access and boundary |
|---|---|---|
| E01 · Compile, diagnose, locate issues and inspect receiver budget | Context for event count and diagnostic messages | Read severity, code, affected IDs, events per clip, keys, bytes and limits. Empty output also blocks export. |
| E02 · Compare an existing show.bin with the current show | Manual | Review a user-picked file, then read differences in profiles, events or cues. A byte match says nothing about music, drill or physical playback. |
| E03 · Export v5 show.bin | Manual | Review the compiled revision and destination in Studio. Export writes a file only. |
| G11, G13 · Show review. Check each passage for gaps, hidden clips, field effects and formations | None yet | Read the findings for a passage with exact times and props. Draft what to look for. Leave agreeing to a difference to the director. |
| G32 · Practice the remote. See what each press does | None yet | Read the simulated outcome of a press. Never claim that it was seen on a prop. |
| G20, G22 · Handoff. Compare with an earlier file and keep field notes | None yet | Read the list of differences. Leave writing field notes and going back to a version to a person. |
| E04 · Preview the run sheet and export a rehearsal ZIP | Manual | Read cue times, passages, prop checklist and formation summary. Review writing a ZIP with project, music, receiver file and printable sheet. |
| H01 · Scan, filter and compare connected receivers and remembered status | Manual | Read a permissioned snapshot with age, connected vs last seen, version, duplicates and missing or outdated props. Keep USB and drive identifiers local. |
| H02 · Review targets, upload, verify readback and reload eligible receivers | Manual | Review the target list and show identifier. Operator confirms in Studio. Report per-target results, including partial failures and reconnect instructions. |
| H03 · Light test, endpoints, chase, evenly spaced pixels and stop | Manual | Manual. Guide the operator to the chosen strip or part and the existing five-second test. Keep Stop immediately available. |
| H04 · Firmware image, BOOTSEL board review and installation | Manual | Manual. Explain compatibility and the board check. Only a person can identify the intended physical board. |

Sources include [compiler](../frontend/src/core/compile.ts), [binary comparison](../frontend/src/core/binary.ts), [rehearsal files](../frontend/src/core/rehearsal.ts), [run sheet](../frontend/src/core/runSheet.ts), [fleet status](../frontend/src/core/fleet.ts), [upload review](../frontend/src/ui/PropsPanel.tsx), [tests and firmware](../frontend/src/ui/ReceiverTools.tsx) and [desktop device service](../internal/device/service.go).

## AI and privacy

| ID and Studio feature | Built-in AI today | Proposed access and boundary |
|---|---|---|
| A01 · Provider, model, local Ollama, connection test, key storage and removal, enable/disable and cost estimates | Manual settings | Manual. An external AI client uses its own model. Never expose Studio credentials or proxy provider requests. |
| A02 · Overview, Selection, Full show, conversation and Clear | User controls context | Read only fields authorized for this connection. Do not inherit chat history, cloud consent or access to other projects. |
| A03 · Ask, cancel, revise, preview, discard, apply and undo | Existing proposal dialog | Draft through shared validation. Show the client source, changes and warnings, then let the volunteer decide in Studio. |

Sources include [settings](../frontend/src/ui/AISettings.tsx), [provider requests](../app_ai.go), [context](../frontend/src/core/aiContext.ts), [action validation](../frontend/src/core/assistant.ts) and [proposal review](../frontend/src/ui/Assistant.tsx).

## Operating details that affect handoff

These details supplement the workflow list. They describe the checked-out Studio version. The [AI task inventory](AI-CAPABILITIES.md) uses the same IDs. Proposed behavior is described separately in the [gap inventory](STUDIO-GAPS.md) and [access requirements](AI-REQUIREMENTS.md).

### What travels with the show

| Location | Records and relationships | What changes on handoff |
|---|---|---|
| Editable .lum · P01–P05 | Schema 2 manifest (schema 3 when the show has prop plans, profiles with mapped light positions, custom effects, saved items or a music map), name, subtitle, length, tempo, marks, cue references, roster, profiles, groups, drill, tracks, clips, optional sequences and audio references plus packaged recordings | Carries design data. The format has no dedicated records for musical intent, confirmed hits, rehearsal observations or sequence placement lineage. |
| Editing session · P06–P08 | Project identity, path, source, import notices, dirty state, selected clips, track and performers, current mode, snap, playhead, loop, camera and undo history | Opening another document replaces editor history. History holds up to 300 entries. A drag can preview many positions and commit once. Recovery copies have no original save path. |
| Local installation · P06, R07, A01, H01 | Profile library, recovery copies, desktop recent paths, provider configuration, credentials and device observations | A colleague opening the same project elsewhere does not inherit these. Windows has eight recent projects, five draft sessions and previous saves for up to five projects. Browser recovery uses the current site's storage. |
| Receiver file · E01–E03 | v5 output, per-address hardware settings, ordered events with optional LED ranges and animation keys, optional cue times | No music, performer labels, drill diagrams or editable templates. A change to movement can still alter position-based lighting. |
| Rehearsal ZIP · E04, V05 | Project.lum, show.bin and Run sheet.html | Opening as an editable copy verifies the compiled lighting against the enclosed project and regenerates the sheet. The offline player has its own playback controls. |

See the [show model](../frontend/src/core/model.ts), [workspace](../frontend/src/ui/session.ts), [desktop recovery](../app_recovery.go), [recent projects](../app_recent.go), [browser archive reader](../frontend/src/core/openFile.ts) and [pack verification](../frontend/src/core/rehearsal.ts).

### Timing and sound · T01–T05, V01–V02

- **Three clocks.** Show beat 0 is measure 1, count 1. Show milliseconds come from the tempo map. Recording time is show time plus the signed music offset. Replacing music resets the offset to zero unless the show has a music map. Aligning beat one uses the current recording position and seeks to show time zero.
- **Pulse and tapping.** The estimator considers up to the first 90 seconds, requires at least five seconds, searches 72–200 BPM in half-BPM increments and can return no estimate. The UI offers half, normal and double. Tap tempo needs at least four taps and uses the median of recent eligible gaps. These operations suggest a tempo for human application.
- **Tempo editing.** BPM ranges from 20 to 400 and meter from 1 to 32 counts. The first segment starts at zero. The settings dialog adds changes at measure starts. The assistant can specify a beat. Beat positions survive tempo edits while their wall times change. Fit show to music accounts for the offset and rounds up to a measure boundary.
- **Cues.** A mark has its own ID, label and beat. Each remote slot points to a mark ID or is empty. One mark can serve several slots. The offline player groups labels at the same beat, adds a start section if needed and ignores marks at or beyond the end. A playback loop ends at the next mark or show end.

Sources include [pulse](../frontend/src/core/pulse.ts), [tap tempo](../frontend/src/core/audio.ts), [music actions](../frontend/src/state/commands.ts), [tempo conversion](../frontend/src/core/tempo.ts) and [player sections](../frontend/src/player/sections.ts).

### What happens when a remote cue is pressed · T04–T05, E03–E04, H01–H02

Source review of Studio and the sibling firmware checkout at `fe87c19`. The designer reports mostly using one-button progression in prior seasons. That experience predates field use of Studio. The current remote source describes a different control layout.

| Stage | Evidence in the current source | Consequence |
|---|---|---|
| Design | [Show model](../frontend/src/core/model.ts) stores marks and four A–D references. [Compilation](../frontend/src/core/compile.ts) resolves the referenced beats to show milliseconds. | A mark can exist without a button. Reassigning a slot changes the destination. Changing tempo can move that destination in seconds. The audio offset is separate. |
| Export | [Browser writer](../frontend/src/core/binary.ts) and [desktop writer](../internal/showbin/showbin.go) append an optional 32-byte CUE1 block with four times. The [run sheet](../frontend/src/core/runSheet.ts) labels assignments. | The file contains time destinations. The full reference recording stays with the project. Loading the remote and loading the prop receivers are separate checks. |
| Remote | In the firmware repository, `picolume_remote/picolume_remote.ino` reads four slots from the end of its local show.bin at startup. A defined A–D press sets master time and starts playback. An unused slot has no jump. Play/Pause toggles and Stop resets to zero. | A direct press can jump forward or backward. Play/Pause does not advance to the next mark. There is no ten-button map or ordered Next control in this sketch. |
| Distribution | The remote broadcasts master time and play state roughly ten times per second. In `picolume_receiver/picolume_receiver.ino`, a received time replaces the local show time. While playing, the receiver advances locally between packets. | All props follow one timeline and render their own scheduled events. The receiver need not choose a cue by button number. Broadcast frequency alone cannot establish measured latency or confirm every prop responded. |

[Practice the remote](../frontend/src/ui/PracticeRemote.tsx) uses [one simulation](../frontend/src/core/remote.ts) of this behavior, which is [checked against both programs](../frontend/scripts/receiver/checkRemote.ts).

The four-slot assumption also appears in [project validation](../frontend/src/core/schema.ts), [assistant actions](../frontend/src/core/assistant.ts), [show settings](../frontend/src/ui/Dialogs.tsx) and [player labels](../frontend/src/player/sections.ts). A ten-button option needs compatibility decisions across these surfaces, export, file comparison, packs, remote inputs, display and firmware. Verify receiver file acceptance and behavior after jumps before claiming compatibility. See [G28–G32](STUDIO-GAPS.md#season-planning-and-live-sync).

### Targeting and physical identity · R01–R07

**Custom layouts today.** In [Prop designer](../frontend/src/ui/PropDesigner.tsx), Draw starts a route in wiring order. Snap, Mirror route, Reverse path, point editing and Test chase support a new drawing. The [position calculation](../frontend/src/core/props.ts) spaces LEDs along the full path by distance. Named ranges are contiguous lengths. Their boundaries are independent of drawn corners. See the [2026 unequal-run exercise](CUSTOM-PROP-DESIGN.md#the-design-test-for-unequal-runs) for where this becomes limiting.

**Working from a reference (R05–R06).** A builder can keep a photograph or plan beside the editor, draw by eye, then use [Split strip and Last LED](../frontend/src/ui/StripLayout.tsx) to record known boundaries. A [prop plan](../frontend/src/ui/PlanEditor.tsx) has a temporary picture overlay, physical scale, locked dimensions and a [light map](../frontend/src/ui/InstallationEditor.tsx) of runs, spacing and measured positions. It can save selections of lights and [preview motion](../frontend/src/ui/MotionEditor.tsx) across them, without output to a sequence or receiver. A hardware profile has none of these, but one made from a mapped plan keeps each light’s position. Neither has a separate rear view. The [assistant’s layout action](../frontend/src/core/assistant.ts) can keep an existing route or select a preset. See [the current manual steps](PROP-DESIGNER.md#what-you-can-do-in-studio-today) before reviewing proposed features X31–X34. The earlier Band Show photo preview is a separate application.

**LED placement (R06).** The [current route calculation](../frontend/src/core/props.ts) includes both endpoints of an open path with two or more LEDs. A single LED sits at the start. Coincident first and last points close a path with at least three points. Studio leaves one space across the seam. A drawn point does not reserve a light. See the [existing spacing tests](../frontend/src/core/designer.test.ts). [Sequence preview](../frontend/src/ui/SequencePreview.tsx) and [receiver tools](../frontend/src/ui/ReceiverTools.tsx) use the same calculation. The [field view](../frontend/src/ui/stadium.ts) uses sampled positions for display. Review the proposed [section edits and precise placement](PROP-GEOMETRY.md) across these views.

- **Performer → section and groups.** A label can change while the ID stays the same. A performer has at most one section and can belong to many lighting groups. Refreshing from sections replaces the membership and color of a group with a matching name, ignoring case. Deleting a performer removes group links and drill positions. A group referenced by tracks cannot be deleted.
- **Performer → prop ID and profile.** The single assignment helper clears a previous holder of that number. Ordered assignment skips numbers held outside the selection. The data format accepts 1–224. Standard receivers select 1–20. Deleting a profile clears its assignments. A roster assignment does not program a physical device.
- **Hardware.** The roster offers WS2812B, SK6812, SK6812 RGBW, WS2811 at 400 kHz, WS2813 and WS2815, plus six RGB color orders. Profiles store 1–4,096 LEDs and brightness cap 0–255. A zero cap can explain a dark prop. A roster setting alone cannot prove a physical match.
- **Prop design.** Staff, Flag, Arch, Ring, Star and Wings presets or a custom route with 2–128 points on a 480 by 320 canvas. The route follows wiring order. Named parts cover all LEDs and have unique names. Resizing a designed strip happens in the designer. Project changes affect assigned performers. A local library copy has an independent life.
- **Hardware changes.** Saving a design, assigning hardware, changing an LED count or deleting a profile is [compared with the current show](../frontend/src/core/assignment.ts) first. A change that leaves split clips, part boundaries, direction or saved sequences behind needs confirmation. Nothing is retargeted automatically.

See [roster operations](../frontend/src/core/roster.ts), [route geometry](../frontend/src/core/props.ts) and [validation](../frontend/src/core/schema.ts).

### Effect reference · L03–L04, L10–L11

**Building a custom effect today (L04, L06–L10).** [Keyframes](../frontend/src/ui/Keyframes.tsx) set values over elapsed step time. Their color strip depicts change over time. The [animation controls](../frontend/src/core/animation.ts) interpolate between keys. Built-in effects can have spatial patterns. The [custom effect editor](../frontend/src/ui/EffectDesigner.tsx) places up to 16 color stops along the path, by height, over time or on a moving head, with a separate trail and brightness. Custom effects are drawn by [one sampler](../frontend/src/core/customEffect.ts) and need receiver firmware 0.4.0. A clip or step can also carry up to 16 [layers](../frontend/src/core/layers.ts) over chosen lights and an entry blend from the look before. The light inspector reports each contribution from the same calculation that draws the field. These need 0.4.0 too. [Compare looks](../frontend/src/core/looks.ts) plays up to eight alternatives for one part of a clip on one clock and reports receiver support and whole-show totals for each. The assistant cannot create one. The [sequence library](../frontend/src/ui/SequenceEditor.tsx) saves project templates. The [assistant](../frontend/src/core/assistant.ts) can save a named sequence while placing it. Its relight action replaces parameters and removes previous keys if no new ones are supplied. See [the manual exercise](EFFECTS-DESIGNER.md#try-a-smaller-version-in-studio-today) and proposals X46–X53.

**Saving looks today.** [Saved looks](../frontend/src/ui/SavedLooks.tsx) keeps palettes, effects and layered looks in the show, with up to 50 versions each. Placed copies are independent. The [library](../frontend/src/core/library.ts) fits a look to another light count and maps named parts only when the names match. [My effects](../frontend/src/core/myEffects.ts) keeps effects and layered effects on this computer for every show, and effects files move them to another one. Palettes and sequences stay in their show.

**Updated 2026 comparison.** The [look guide](UPDATED-2026-SCENES.md#look-guide) maps 13 historical looks to this catalog. The [Studio renderer](../frontend/src/core/render.ts) and sibling general receiver's Breathe effect use a period in seconds of two divided by speed. At the maximum speed of 5, the period is 400 ms. The historical 160 ms eye cycle needs another approach. Even when the period matches, compare starting phase, low and high levels, and color changes. The historical five-color shield and simultaneous moving crossfades have no direct catalog equivalent.

Library lengths are starting values in counts. The controls below are the effect's static parameters. Native strip effects can also carry keyframes. The three compiled effects are timeline choices outside reusable strip steps.

| Effect | Counts | Controls | What the timing means |
|---|---:|---|---|
| Solid | 8 | Color | Steady until the clip ends. |
| Flash | 1 | None | White flash on a fixed half-second cycle. |
| Strobe | 2 | Color | Fixed 33 ms on and off intervals. |
| Breathe | 16 | Color, speed | Swelling brightness follows effect speed. |
| Heartbeat | 8 | Color | Double pulse. |
| Alternate | 8 | Two colors | Alternates along the strip. |
| Chase | 8 | Color, speed, width, reverse | A moving segment. Clip length and travel rate are separate. |
| Wipe | 8 | Color, reverse | Fills over the clip duration. |
| Scanner | 8 | Color, speed, width | Bounces along the strip. |
| Meteor | 8 | Color, speed, width, reverse | Moving head with a fading tail. |
| Rainbow | 16 | Speed | Moving gradient. |
| Rainbow Hold | 8 | None | Fixed gradient. |
| Energy | 16 | Two colors | Flowing texture. |
| Sparkle | 16 | Color | Random glints. |
| Glitch | 4 | Two colors | Interference pattern. |
| Fire | 16 | None | Flickering ember effect. |
| Prism | 16 | Two colors, direction | One solid per occupied position band. |
| Field Wipe | 8 | Two colors, direction | Each occupied band switches at its midpoint within the sweep. |
| Beat Pulse | 16 | Color | Full downbeat, reduced other counts and explicit black between pulses. |
| Custom effect | 16 | Color stops, head, trail, levels, pulse | Each part of the look has its own period in seconds or counts. |

**Spatial and tempo details.** Prism and Field Wipe group positions at clip start into up to eight bands, left to right, right to left, front to back or center out. They do not continuously regroup during motion. Beat Pulse steps from the clip start by one beat. Its color lasts up to 0.27 beat and full counts normally cost two events each. Explicit black covers lower tracks. A gap lets lower tracks show through.

Sources include [effect definitions](../frontend/src/core/effects.ts), [renderer](../frontend/src/core/render.ts), [sweep coordinates](../frontend/src/core/spatial.ts) and [event expansion](../frontend/src/core/compile.ts).

### From a step to the field · L01–L10, V03–V04

**Direction on a custom prop (R06, L04, L09).** The [sequence editor](../frontend/src/ui/SequenceEditor.tsx) exposes Reverse for Chase, Wipe and Meteor. The [renderer](../frontend/src/core/render.ts) evaluates each contiguous part with its own local LED index and length. The [Mirrored chase starter](../frontend/src/core/sequenceStart.ts) reverses alternating halves and steps. Field Wipe uses a performer’s field position. None of these operations compares individual lights by height on one prop. Try [the current three-range approximation](ANIMATION-PARTS.md#what-studio-already-does) before reviewing X40–X45.

1. **Target.** A track references one group. New tracks go on top. Higher tracks win, then later clip starts within one track, then later entries on ties. The editor uses solo or hide flags. Export considers every track.
2. **Edit time.** Snap can be off, a quarter, a half, one, two or four beats. Alt allows free dragging. Copy and paste use Studio's internal clip collection. A single-track paste can retarget to a selected track. A multi-track paste keeps the original track references. Placement checks for locks and available time.
3. **Start a sequence.** A whole-strip sequence starts with Wipe, Meteor and Sparkle over 4 + 2 + 2 counts. Profile mode copies part names and lengths. Templates offer two-part Mirrored chase, three-part Mixed effects or four-part Alternating colors. The first assigned performer's profile drives preview. Placement checks all targeted strip lengths.
4. **Edit steps.** All parts share a step duration of at least 0.125 beat. Split, boundary edits and merge alter layout across all steps. Merge keeps the selected part's effects. Effect controls are local to one step and part. The custom editor can loop, pause, rewind, scrub and display the prop route. Its visual loop covers one pass without the soundtrack.
5. **Animate.** Steady, Fade in, Fade out, Swell, Color drift and Accelerate presets. Two to sixteen keys increase from 0 to 100 percent of elapsed step time. Brightness uses 0–100, speed 0.05–5 and width 0.05–1. Curves are Linear, Smooth, Ease in, Ease out and Hold. Clearing keys restores static settings.
6. **Place.** Saving a template creates no events. Placing creates independent clips for each step and pass. A replacement on the same track preserves material outside the interval, but surviving tails restart their effect. Another track can hide the placed clips without a same-track overlap warning.
7. **Review.** Strip preview, field simulation, compiled data and actual hardware answer different questions. The renderer approximates physical appearance. A cue time or matching file cannot confirm what a spectator sees.

Sources include [layout defaults](../frontend/src/core/sequenceStart.ts), [preview](../frontend/src/ui/SequencePreview.tsx), [key editor](../frontend/src/ui/Keyframes.tsx), [segment editing](../frontend/src/core/segments.ts) and [placement checks](../frontend/src/core/sequences.ts).

**Different parts of one strip.** A profile defines the route and part boundaries. A segmented sequence gives each part its own effect and animation within a shared step. Each step stores one duration for all parts. On the timeline, a part can hold [later looks](../frontend/src/core/parts.ts) that start at their own times. [Part timing](../frontend/src/ui/PartTiming.tsx) edits them. Two effects on separate tracks aimed at the same performer can compete for priority. They do not automatically combine into separate physical ranges. See [sequence structure](../frontend/src/core/model.ts) and [part editing](../frontend/src/core/segments.ts).

### Formation behavior · D01–D06

- Field X runs 0–100 yards from the left goal line. Y runs 0–53.33 yards from the front sideline. Presets include Wings, Ripple, Rings, Chevron, Block and Helix. Snapshot uses positions at the chosen beat. Group shifts stop at the boundary while preserving spacing.
- A set records **arrival**. Movement occupies the last counts before arrival. The preceding interval is a hold. Retiming preserves order with a minimum 0.01-beat separation in the drill editor. Adjacent move lengths can shrink. Timing in seconds converts through intervening tempo segments.
- The simulation interpolates straight lines. A missing current dot can display a default line position. A missing destination can appear to stay still. The assistant's travel summary currently substitutes zero for a missing endpoint. These cases do not establish that the performer stood still.
- Drill import reads coordinate text or tabular data, can use a default performer label and starting measure, matches people, replaces the set list and may lengthen the show. New people have no section, prop or profile. The dedicated AI dialog restricts edits to one arrival.

See [field interpolation](../frontend/src/core/drill.ts), [set operations](../frontend/src/core/drillEdit.ts), [import](../frontend/src/core/drillImport.ts) and [assistant travel context](../frontend/src/core/aiContext.ts).

### Diagnostics and device evidence · E01–E04, H01–H04

| Finding | Current codes or condition | Meaning |
|---|---|---|
| Export blocked | `duplicate-prop`, `no-profile`, `unknown-effect`, `segment-size`, `event-limit`, `key-limit`, or zero events | The Export dialog also checks emptiness independently of compiler severity. Limits are 512 events and 1,024 animation keys including repetitions. |
| Review needed | `firmware-id`, `no-props`, `past-end`, `overlap`, `mark-past-end`, `unpatched` | An export can succeed with these issues. The overlap diagnostic covers the same track. |
| Information | `cue-unassigned`, `mute-exported` | Check all four assignments directly. The partial-cue notice does not appear when every slot is empty. |
| Receiver status | Current, outdated, empty or unknown, plus connected or remembered | An attached receiver takes precedence over ledger history. A new scan updates the ledger. Current means matching lighting bytes by identifier. |
| Upload | All attached receivers in upload mode are reviewed, then rescanned. A changed list, missing compatibility details or duplicate ID can stop the batch. | File writes can succeed on some drives and fail on others. Reload requests and remaining mounts have separate results. |
| Physical operation | Whole strip or part, endpoint, chase or distributed test, color and stop. Firmware review uses the bundled image and the connected bootloader. | A test is capped at five seconds, up to 16 pixels at once and the lower of the profile cap or 24/255. Bootloader identity alone does not prove board purpose. |

See [diagnostics](../frontend/src/core/compile.ts), [export controls](../frontend/src/ui/Dialogs.tsx), [scan and upload](../app_devices.go), [fleet records](../frontend/src/core/fleet.ts) and [physical controls](../frontend/src/ui/ReceiverTools.tsx).

### Current assistant boundaries · A01–A03

| Path | Included today | What can be missed |
|---|---|---|
| Overview | Tempo, playhead, selection, tracks, groups, performers, profiles, formation summaries, clip summaries, marks, cue bindings, event count, messages and optional audio levels | No raw recording, complete wiring geometry or full sequence steps. A summary can still reveal labels. |
| Selection | Selected performers and positions, selected clips or selected track's clips, shared timing, track and profile information | Omits marks, cue assignments, audio levels and diagnostic messages. It is unsuitable for a complete rehearsal briefing. |
| Full show | Adds set positions, route points, detailed clips and sequences | Even this projection omits some model fields such as profile brightness cap and audio offset. |
| Proposal | Up to 96 ordered actions. Lighting can specify 128 steps, 64 plays and up to 64 parts per segmented step. One proposal is checked as a whole. | Editor and assistant limits differ. A 120-person custom formation can exceed the action count. An unrelated compiler error can block a draft. |

The [context builder](../frontend/src/core/aiContext.ts) reduces the music envelope to at most 128 samples. The [dialog](../frontend/src/ui/Assistant.tsx) includes up to three recent turns and a pending proposal when revising. The [planner](../frontend/src/core/assistant.ts) validates the cloned show and compiler output. These are properties of the built-in assistant. An outside app has [separate permissions](AI-ACCESS.md#what-5a-does) and does not use this context.

## Keeping the map current

When a workflow changes, update its row and the linked implementation. For an added operation, record its permission, what the reviewer sees, what can be undone and one success and refusal case. Check the [show model](../frontend/src/core/model.ts), [backend interface](../frontend/src/platform/backend.ts) and assistant action union during releases. Track shipped external capability versions separately from planned access.
