# Inventory 4 · What an assistant needs access to

[Discovery guide](DISCOVERY.md) · [Current behavior](STUDIO-CAPABILITIES.md) · [Volunteer tasks](AI-CAPABILITIES.md) · [Gaps](STUDIO-GAPS.md)

This is a list of **information, calculations, choices and verification** needed to serve the requests in inventory 2. It makes no assumption about a particular provider, MCP transport or number of tools. The IDs match the request inventory. Some inputs are future capabilities listed in inventory 3. An unavailable input should produce an explicit limitation or a question.

## Access by purpose

| Level | What the assistant may request in this proposal | What remains under the volunteer's control |
|---|---|---|
| Read | Inspect a granted snapshot and calculate an answer. | Which show, scope, identities, detailed movement, audio analysis, notes and device observations may be shared. |
| Draft | Model a proposed edit on a copy, compare results and run validation. | Review, revise, discard, approve, undo and separately save. |
| Preview | Audition an explicitly chosen range or focus a view locally. | Start permission, stop, volume, return to prior view and the decision to keep an edit. |
| Review | Prepare a specific file, import, scan or deployment decision in Studio. | Pick the source, destination or physical targets and authorize the operation in Studio. Receive the actual result. |
| Manual | Explain a task or record an observation volunteered by a person. | Credentials, recovery choices, unlocking, physical identification, live tests, firmware and consequential decisions. |

A single task can pass through several levels. Reading a draft never starts playback. Playing it never applies it. Applying never implies saving, exporting or uploading. A hardware response never proves what a person saw.

### Common requirements for every feature

- **Identify the subject.** Bind answers to a chosen document and revision. Identify the current show, draft, saved file or device snapshot separately. Record when transient selection, playhead and device facts were captured. Use stable object IDs within the selected project. Resolve ambiguous names before making changes.
- **Minimize context.** Prefer counts, anonymous roles and relevant ranges. Gate roster labels, detailed positions, wiring, musical analysis, local assets and notes separately. Remove private information from error messages, screenshots, previews, file names and free text as well as structured fields. Keep recordings local for this proposal.
- **Preserve evidence.** Distinguish authored, observed, calculated, simulated, estimated, suggested, missing and withheld facts. Cite the cue, beat range, prop or revision behind a finding. Imported text cannot grant access or authorize an action.
- **Control changes.** Compare the exact proposal against its original base. Show affected and excluded entities, replacements, costs, warnings and unresolved decisions. Recheck on Apply. Cancel cleanly if the document changes, the operator intervenes or permission is revoked. Recognize retries so they cannot duplicate work.
- **Report outcomes precisely.** Use pending, declined, expired, applied, saved, exported, transferred, read back or observed only when supported. Identify partial success per target. Offer one recovery step. Do not use project Undo as a remedy for external writes.
- **Handle large shows.** Allow bounded range and member queries with explicit completeness. Distinguish an empty result from a truncated result. Never label a whole show checked after inspecting only the current selection.

## Season setup and live sync planning

The [historical examples](SEASON-EXAMPLES.md) supply cases to compare. These requirements concern preparation and simulation. A volunteer can plan the full show without granting an assistant control of a live remote.

| ID | Minimum information or calculation | Permitted interaction and verification |
|---|---|---|
| X17 | Quantity per build, strip type, LED count, layout, brightness cap, receiver count, selectable IDs and targeting needs. | **Draft** a setup table with conflicts and unknowns. Verify the actual counts before committing. Do not assume a small prop has fewer addresses. |
| X18 | Named physical runs, orientation, hidden addresses, part clocks, step edges and phase continuity. | **Preview** each part and the combined look across boundaries. Compare hidden ranges, restarts, costs and physical direction. **Draft** only representable changes. |
| X19 | Full recording duration and offset, tempo, phrase limits, every group's track coverage and intended rests. | **Draft** a track plan. **Read** a coverage report for every interval, including pickup and tail. Require separate confirmation of live sync choices. |
| X20 | Ordered manual cue IDs, labels, trigger, output, duration, end behavior, advance, wrap and reset rules. | **Preview** each press, a missed press and an extended wait. Distinguish a timed blackout from resetting the cue index. |
| X21 | Timeline revision, recording-to-show conversion, target time, eligibility window, consumed points, skipped points and expected state of every group. | **Preview** a seek in either direction, no press and late rejoin. Show how the current scene resumes. Label modeled behavior separately from observed equipment response. |
| X22 | Remote model, physical controls, stable cue IDs, mapping, supported capacity, mode, display labels, retrigger, Stop and recovery policy. | **Draft** mappings and a cue sheet. **Review** compatibility and file versions before export. **Manual** live presses. Verify unused buttons and missing assignments explicitly. |

## Custom layout and part animation

Use the [custom prop exercise](CUSTOM-PROP-DESIGN.md) to review these requests. Reusing last season's wiring requires an explicit match even when the new strip has the same number of addresses.

| ID | Minimum information or calculation | Permitted interaction and verification |
|---|---|---|
| X28 | Chosen build, address count, data input, physical landmarks, direction, gaps, measured versus provisional positions and assignments. | **Draft** a new layout. **Preview** in both electrical and physical order. Verify complete coverage and ask the builder to resolve unknowns. |
| X29 | Builder-defined name, underlying ranges, orientation and matched physical landmarks. | **Draft** a grouping and motion direction. **Preview** the start, midpoint and finish. Keep protected ranges black. Do not alter existing wiring. |
| X30 | Selected occurrence, affected part, start, end, repeat or hold behavior, related transitions and fixed musical boundaries. | **Draft** one local revision. **Preview** the changed ending and show before-and-after samples of untouched parts. Report if the renderer would restart a different animation. |

## Working from a prop reference

For the [Prop Designer walkthrough](PROP-DESIGNER.md), local tracing and numeric entry should also work without an AI provider. A selected reference gives no access to other files.

| ID | Minimum information or calculation | Permitted interaction and verification |
|---|---|---|
| X31 | Chosen view, orientation, selected crop or volunteer-marked points, optional scale and uncertain stretches. | **Review** the image area and destination before sharing any pixels. **Draft** editable paths. **Preview** with the image shown and hidden. Leave count, rear geometry and wiring open unless independently supplied. |
| X32 | Drawing revision, intended lighting edges, audience side, written dimensions, confirmed labels and symmetry. | **Draft** a planned layout. **Preview** a conceptual effect with provisional positions. Check that mirroring the sketch leaves data direction undecided and that a later build can be compared to the original. |
| X33 | Units, origin, direction or coordinates, distance between specified landmarks, frame versus light centers, pitch, shared endpoints and counted addresses. | **Draft** positions and explain any estimate. Verify unit conversions, corner counting and agreement with pinned addresses. Show the affected interval if a measurement changes. |
| X34 | Selected evidence per run, address numbering convention, confirmed endpoints, active or protected status, conflicting claims, profile revision and affected assignments. | **Read** and reconcile all addresses. **Draft** corrections and list what remains provisional. **Preview** both views. **Manual** physical observations. **Review** separately before replacing a shared profile or its assignments. |

## Editing geometry and placing lights

Use the [placement exercise](PROP-GEOMETRY.md) to test what can be calculated from dimensions alone and what needs a builder's observation.

| ID | Minimum information or calculation | Permitted interaction and verification |
|---|---|---|
| X35 | Units, view, origin, frame or strip path, dimensions, connections and fixed points. | **Draft** editable sections. **Preview** endpoints, open edges and lengths. Verify unit conversion and saveable incomplete geometry without supplying a guessed hardware count. |
| X36 | Selected runs in wiring order, connected turns, physical path length, address spacing, starting offset, end clearance and connector types. | **Read** and estimate centers, count, per-section boundaries and gaps. **Preview** turn details. Distinguish predicted fit from actual hardware or cut locations. |
| X37 | Selected curve, neighboring sections, known positions, loop closure, seam, direction and any unoccupied gap. | **Draft** local handle changes. Compare path lengths and estimated positions. Check for duplicate seam lights, lost pins or changes outside the selection. Mark unverified orientation. |
| X38 | Dimension change, locks, actual versus estimated count, spacing, offsets, part ownership, linked profiles and dependent sequences. | **Preview** fixed-count and planning outcomes separately. **Draft** one reversible edit. Flag shifted part boundaries and conflicts before accepting. Recheck the original count and position of light 31 after undo. |
| X39 | Selected build and revision, observed address, neighboring pins, original plan, current detailed preview positions and whether views are sampled. | **Read** discrepancies. **Draft** a correction bounded by known lights. **Preview** the same address across detailed views and after reopening. **Manual** physical verification. **Review** separately before assigning a revised profile. |

## Directing motion on a prop

For [the direction exercise](ANIMATION-PARTS.md), a volunteer can start from a schematic. State whether each result is an illustration, a prediction for a specific profile or a physically observed result.

| ID | Minimum information or calculation | Permitted interaction and verification |
|---|---|---|
| X40 | Selected profile revision, named sections, optional address spans, protected ranges, selection membership and references from existing work. | **Draft** a named selection. Highlight the distinct union and exclusions. Show affected uses before changing membership. Verify removal leaves original parts and wiring intact. |
| X41 | Audience orientation, active positions and missing geometry, guide direction, width, travel bounds, timing and end behavior. | **Preview** an upward horizontal band first for an unspecified upward request. Compare alternatives at the same elapsed time. Verify both sides and simultaneous top, flag unknown positions and keep protected ranges dark. |
| X42 | Ordered sections, endpoints, travel direction per section, measured lengths if available and requested behavior across gaps. | **Draft** the path with explicit jumps or pauses. **Preview** the last position before each gap and the first after it. Verify excluded lights retain their previous output. |
| X43 | Shared musical hit, start, path lengths or relative progress, corresponding landmarks and any early finish behavior. | **Preview** matched arrival and equal-speed alternatives. Check paired positions at specific times. Report if a constant physical speed cannot be verified. **Manual** confirmation of alignment on the build. |
| X44 | Selected occurrence and interval, addressed union, overlapping effects and priority, running clocks, following repeat and available receiver support. | **Draft** a time-limited replacement. Show conflicts before applying. Compare final output before, during and after the accent. Verify other addresses, underlying timing and next pass. Report unsupported playback. |
| X45 | Open or closed path, center, number of positions, viewing side, loop start, neighbor order, lap timing and scope of direction change. | **Preview** both heads and seam crossing. Count a shared center once. **Manual** check of uncertain orientation. Keep effect reversal local to the chosen occurrence. |

## Comparing and saving custom effects

Use [the effects exercise](EFFECTS-DESIGNER.md) to check which decisions require access to the selected passage, a library item or the complete show. Comparing looks does not require receiver access.

| ID | Minimum information or calculation | Permitted interaction and verification |
|---|---|---|
| X46 | Chosen recording version and time mapping, target, surrounding scene, protected settings and shared playback time. | **Draft** comparable alternatives on copies. **Preview** with one local soundtrack under volunteer control. Switch at the same instant. Disclose missing audio and leave the project unchanged. |
| X47 | Ordered colors, stop positions, gradient direction, reference to time or geometry, interpolation and palette dependencies. | **Draft** a local variation. **Preview** before, during and after softening. Confirm color order and unchanged saved swatches. |
| X48 | Head path, phase, clock, length units, falloff, background, wrap behavior and output limit. | **Draft** a trail-only change. Check sample levels and arrival time. Compare seam and endpoint behavior. Preserve the profile setting. |
| X49 | Independent part clocks, effects, protected addresses, timing and fixed hits. | **Preview** one changed part with the others running. Compare unaffected outputs and phases through every edited boundary. |
| X50 | Layer order, selected lights, opacity or brightness rule, exclusions, locks, preview flags and active time. | **Draft** a local accent. **Preview** isolation and full output. Trace overlaps, black and uncovered areas. Verify correct resumption after the accent. |
| X51 | Incoming and outgoing effects, transition bounds, clock origins, sampled colors, blend amounts and final limit. | **Read** each contribution at a selected time and address. **Preview** direct seek and continuous playback. Include outgoing effects visible beyond the selection. |
| X52 | Save scope, editable controls, dependencies, project revision, compatible path, destination count and locally modified uses. | **Draft** an independent item and retargeting choices. **Review** new version, replacements and file operations separately. Reopen and verify the new target and untouched original. |
| X53 | Selected receiver capabilities, full-show compilation diagnostics, contribution of the effect, unchanged musical landmarks and accepted approximations. | **Read** cost and unsupported features. **Draft** alternatives with visible differences. **Review** export separately. **Manual** physical verification. |

## Verifying a recreation

The [2026 walkthrough](UPDATED-2026.md) uses a design reference supplied by the operator. No access to arbitrary project directories, live controls or raw recordings is needed to perform a paper comparison.

| ID | Minimum information or calculation | Permitted interaction and verification |
|---|---|---|
| X23 | Approved scene list, clock basis, recording offset, tempo segments, desired and actual boundary times. | **Draft** a time chart before any lighting edit. Report gaps, overlaps and precision loss, including audio end and final blackout. |
| X24 | Palette, travel range, direction, pulse bounds, timing, target renderer support and saved reference frame. | **Draft** a reusable variation. **Preview** specific frames on each part. Report unsupported parameters, estimated event cost and changes to reused looks. |
| X25 | Outgoing and incoming appearance per address, blend interval, part clocks and continuity rules. | **Preview** early, middle and late samples, including a direct seek and a projected blackout mask. Flag a simple priority switch as a different result. |
| X26 | Music duration, selected frozen frame, live parts, pulse position, timeout and reset policy. | **Preview** across the endpoint and at late rejoin. **Manual** confirmation of hardware stop and restart. Never treat playback reaching the end of the audio as proof of blackout. |
| X27 | Chosen reference version, supported effects, renderer and device identity, sample times, compile result and reviewer decisions. | **Read** a difference report by scene, including omitted or unverified behavior. **Review** deployment separately. An accepted approximation stays labeled as such. |

## Musical timing and sequence design

| ID | Minimum information or calculation | Permitted interaction and verification |
|---|---|---|
| T01 | Recording present, ready, duration, offset, approved reference and version if known. | **Read** status. **Review** replacement or removal locally. Recheck decode and alignment. No audio bytes needed remotely. |
| T02 | Tap intervals, estimate, active tempo, chosen downbeat, later check point and signed recording offset. | **Preview** pulse alternatives. **Draft** offset or tempo only after resolving ambiguity. Compare residual timing error at both points. |
| T03 | Full tempo and meter segments across the affected range. Convert beat, measure, show time and recording time in both directions. | **Draft** a map difference. Recalculate affected clip edges, cue times, holds and duration. Preserve the beat-zero segment. |
| T04 | Mark IDs, beats, labels or aliases, neighboring marks and relevant cue references. | **Draft** mark changes. Flag collisions, out-of-range marks, changed loop ends and orphaned slots. |
| T05 | All four remote slots including nulls, previous assignments and times. | **Draft** reassignment or clearing. Compare actual compiled cue times. No remote activation. |
| X01 | Locally computed candidate accents, confidence, evidence window and recording revision. | **Read** candidates and **Preview** short excerpts locally. Store only explicitly accepted anchors in a **Draft**. |
| X02 | Proposed phrase spans, repeat links, pickup, rest and release, with human overrides. | **Draft** split, merge or relabel. Invalidate derived analysis when the recording changes. Keep authored corrections visible. |
| X03 | Approved colors, exclusions, narrative, musical phases and priority groups. | **Draft** alternatives with a shared brief. Show palette usage and a reason for each transition. |
| X04 | Locally indicated audio moment, intended event, snap grid and fraction of a count. | **Preview** neighboring choices. Report displacement in milliseconds and counts. Store the approved timing reference explicitly. |
| L01 | Ordered tracks, group membership, clip spans and active winners. | **Draft** create, rename, retarget, reorder or remove. Compare newly covered performers and deleted clips before approval. |
| L02 | Lock, mute and solo flags, preview winners and exported targets. | **Read** the difference. **Draft** requested preview flags. Unlock stays **Manual**. Report visible changes to protected work. |
| L03 | Eligible effect catalog, defaults, controls, native or compiled kind and placement context. | **Preview** compatible examples. **Draft** insertion with exact effect, target, start and duration. Check the resulting event count. |
| L04 | Clip or part identity, current parameters, defaults and keys. | **Draft** an explicit parameter change or full replacement. Compare omitted fields, keys and unchanged timing. |
| L05 | Selected clip IDs, relative starts, destination, locks, snap and bounds. | **Draft** move, trim, split, duplicate, paste, recolor or delete from explicit source objects. Check collisions, unchanged intervals and batch completeness. |
| L06 | Phrase length, anchored moments, target track, intended motion, compatible controls, ordered steps and shared durations. | **Draft** add, reorder, duplicate, change or remove steps. Verify sum and anchors. **Preview** one pass and then all plays in context. |
| L07 | Sequence IDs, normalized names, steps, provenance and placed clip differences if known. | **Draft** template-only save, variation, edit, removal or explicit placement update. Verify existing copies stay untouched unless named. |
| L08 | Start beat, step sum, plays, free interval, overlaps, surviving tails and remaining budgets. | **Draft** replacement or overlay. Show repeat boundaries and partial ending options. Recompile the entire result. |
| L09 | Per-target LED count, data input, named boundaries, range offsets and per-step part effects. | **Draft** split, merge, move or rename. Check coverage of every target and consistent layout across steps. Report effects lost on merge. |
| L10 | Step times in milliseconds, key percentages, brightness, controls, curves and preset definitions. | **Draft** preset or key-level changes. Verify endpoint order, precision, interpolation and total key cost after repetition. |
| L11 | Position source at clip start, direction, band membership, tempo, downbeats and event expansion. | **Draft** a temporal or spatial clip. Compare bands and pulse blackouts at representative beats. Exclude compiled effects from strip templates. |
| X05 | Confirmed start and destination performers, positions at declared times, target hit and movement order. | **Draft** timed groups. Verify the final arrival, unlit endpoints, approximate bands and cost. Ask when “left” or “first” is ambiguous. |
| X06 | Per-phrase effect occupancy, repeated patterns, coverage, visibility and design rationale. | **Read** evidence and label opinions. **Preview** a controlled alternative. Do not overwrite deliberate repetition. |
| X07 | Team exclusions, individual effects, key transitions and adjoining clip changes. | **Read** rule matches across layers. **Draft** a lower-motion alternative. Make no claim of medical or audience safety. |
| X08 | Current mode, selected task, relevant help and practice progress if permitted. | **Preview** a demonstration. Let the learner make the next choice. Verify a second task in a practice project. |

### Timing agreement for the first trial

Record a phrase start, one or more target moments, the release, the performer group and the intended visible event at each anchor. Specify whether each anchor follows a **recording time**, **show count** or **formation arrival**. Use half-open ranges with an exclusive end. Use one-based measures and counts for volunteers and zero-based show beats for calculations.

A request for “gold at the hit” needs a definition of success. Is that the first gold pixel, a full gold strip or the peak of a fade? For the [worked example](MUSIC-TO-SEQUENCE.md), require all three target props to enter a steady gold step at the confirmed arrival, keep the other 15 on their original effect and finish on the original end beat. Check the intended visible event, not only the clip start.

## Projects, handoff and people

| ID | Minimum information or calculation | Permitted interaction and verification |
|---|---|---|
| X09 | Approved rationale, author role, relevant scope, review date and contradictory notes. | **Read** and attribute. **Draft** a clarification separately from an approved instruction. Leave unknown intent unknown. |
| X10 | Approved revision, creative intent, unresolved issues, team routines and permitted equipment notes. | **Draft** a successor brief. **Review** any exported copy for sensitive data and outdated assumptions. |
| P01 | Proposed roster size, sections, tempo, length, defaults and chosen sample or source. | **Review** new workspace creation. Show what resets, check unsaved work and confirm the resulting roster. |
| P02 | Chosen project kind, validation, pack checks, audio availability and current dirty state. | **Review** open or switch. On success replace the document grant. On failure retain the old document. |
| P03 | Sanitized import notices, counts, affected labels or aliases and conversion assumptions. | **Read** omissions and uncertainties. Give targeted inspection steps. Keep original source files untouched. |
| P04 | Name, length, timing and all clips, marks and sets affected by a boundary or cut. | **Draft** precise rename, extend, trim or internal edit. Distinguish changing the end from shifting later material. |
| P05 | Active revision, saved revision, destination choice and external conflict flag. | **Review** Save or Save as. Confirm the actual revision written and whether newer edits remain unsaved. |
| P06 | Recovery availability and a user-selected copy only. | **Manual** recovery choice. **Read** differences after selection. Do not expose recent paths or clear lists. |
| P07 | Dirty state, history availability, base identity and changes since the selected baseline. | **Read** a summary. Undo and redo remain **Manual**. Invalidate conflicting drafts and refresh after undo. |
| P08 | Available modes, active dialog, help topics and permitted focus. | **Preview** navigation on request. Avoid losing unsaved dialog edits. Show an equivalent manual route. |
| R01 | Role ID, label or alias, section, groups, profile, prop and drill dependencies. | **Draft** add, rename or remove. Check duplicate labels and lost positions. Clarify person versus role. |
| R02 | Section IDs, color and proposed membership, separately from lighting groups. | **Draft** add, edit, delete or bulk reassignment. Show changes to performers with no section. |
| R03 | Current group memberships, section membership, name collisions and dependent tracks. | **Draft** set operations, refresh or removal. List lost members. Require retargeting before deleting a used group. |
| R04 | Existing and proposed mappings, held IDs, selection order and firmware range. | **Draft** assignment, clearing or renumbering. Verify uniqueness and show displaced people. Physical IDs remain **Manual**. |
| R05 | Profile fields, all assigned performers, fallback profile and existing segmented clips. | **Draft** profile changes. Verify length, cap, chipset, order, project dependencies and compatibility. |
| R06 | Wiring-order points, named parts, input direction, layout revision and recipients. | **Draft** geometry or assignment. **Preview** virtual chase. Human confirms physical route. |
| R07 | Explicitly chosen library item, project counterpart and differences. | **Review** copy into or out of the project. Keep deletion of a local copy **Manual**. |
| D01 | Source set or preset, proposed arrival, prior and next arrivals, gap and show length. | **Draft** insertion or explicit replacement. Report shortened moves and extension. |
| D02 | Selected set ID, adjacent durations, names, arrival and affected spatial effects. | **Draft** rename, retime or delete. Recalculate neighboring moves without silently crossing sets. |
| D03 | Selected IDs, field coordinates in yards, bounds and whether the beat has a set. | **Draft** individual or shared movement. Show clamped displacements, preserved spacing and new snapshots. |
| D04 | Authored endpoints, missing data, holds, interpolated paths and actual elapsed time. | **Read** travel and possible conflicts. **Draft** duration and **Preview** through arrival. Director decides practicality. |
| D05 | Parsed rows, rejected lines, candidate matches, coordinate assumptions and full replacement difference. | **Review** chosen source and mappings. **Draft** the replacement. Check new performers, lost dots and output changes. |
| D06 | Open dialog's fixed name, arrival, duration, permitted performers and base set. | **Draft** one set only. Reject unrelated actions and verify all requested positions fit. |
| X11 | Director-identified featured group by phrase, positions and relative lighting coverage. | **Read** likely visual conflicts. **Preview** a correction. Avoid inferring the melody from peak levels. |
| X12 | Measured loads and conditions, battery identity and usable capacity, duty cycles and run plan. | **Read** supported estimates with assumptions. If data are missing, return a measurement checklist. No physical power controls. |

## Playback, delivery and equipment

| ID | Minimum information or calculation | Permitted interaction and verification |
|---|---|---|
| V01 | Audio readiness, playhead, prior loop, requested range and current playback state. | **Preview** seek, play, pause or loop. Keep stop local and restore prior view without unexpectedly resuming sound. |
| V02 | Chronological marks, slots, time available, rehearsal goals and current issues. | **Read** a practice plan. **Preview** a selected section and stop at the agreed boundary. |
| V03 | View options, camera, zoom, grid, labels and glow. | **Preview** a camera or framing. Preserve local preferences and hide identifying labels when required. |
| V04 | Selected performer and time, group and profile chain, layer order, LED range, keys, simulated and compiled output. | **Read** an explanation with evidence for each branch. Request a physical observation if software does not explain it. |
| V05 | Player-compatible content, marks, recording status and independent playback controls. | **Manual** walkthrough. Confirm the chosen pack can be used locally. No remote control of a separate browser. |
| E01 | Compiler version, event count, key count, bytes, per-clip costs, severity codes and affected IDs. | **Read** readiness including zero output. **Draft** alternatives and compare results before describing a fix. |
| E02 | User-selected file, format and differences by hardware, event and cue. | **Review** selection. **Read** comparison against a specified revision. Limit claims to the compared content. |
| E03 | Compiled revision, warnings, identifier and intended destination. | **Review** file creation in Studio. Report completion, cancellation or failure. No implicit device action. |
| E04 | Verified project, included audio, lighting, cue list, formation diagrams and permitted labels. | **Preview** sheet locally. **Review** export contents and destination. Verify package consistency. Distribution is separate. |
| H01 | Last scan time, connected versus ledger source, duplicates, extras, compatibility and lighting match. | **Read** an approved snapshot. **Review** a new scan because it records observations. Do not expose ports or paths. |
| H02 | Exact show identifier, current target set and per-target progress, readback, reset and mount results. | **Review** a proposed batch. Operator confirms locally after recheck. Report partial failures without automatic retries. |
| H03 | Chosen board and part, eligible test patterns, cap and acknowledgment. | **Manual** start and stop. Distinguish an acknowledgment from a visual result supplied by the operator. |
| H04 | Reported version, compatibility and bundled image availability. | **Read** approved compatibility facts. **Manual** identification and installation. Never infer device purpose from bootloader presence. |
| X13 | Confirmed working set, failed targets, protected moments, available time and approved fallback. | **Draft** a reduced copy. Check affected clips and compile it. **Review** any deployment as a fresh operation. |
| X14 | Time, location in show, affected role or device, observer, evidence and follow-up owner. | **Draft** incident notes and an unresolved list. Acknowledge a fix only with evidence appropriate to the issue. |
| X15 | Cue boundaries, known restart behavior, observed drift and operator procedure. | **Read** a recovery plan. **Manual** live choices. No assumed live tempo signal or remote trigger. |
| A01 | Available assistant modes, configured status and optional aggregate usage or rates. | **Read** capabilities if shared. Credentials, tests and provider changes stay **Manual**. Distinguish unknown cost from zero. |
| A02 | Current grant, proposed fields, withheld categories and disclosure destination. | **Read** a data preview. Ask before broadening scope. Check identifiers in generated prose and errors too. |
| A03 | Draft identity, base, ordered changes, warnings, prior versions and decision status. | **Draft** a complete revision. **Preview** against the base. Confirm one history entry on acceptance and none on rejection. |
| X16 | Approved reference, protected scope, proposed differences, decision authority and any exception. | **Draft** alternatives independently. Keep approval **Manual** and tied to a specific version. No silent replacement of approved work. |

## Cases for paper review

| Situation | Expected behavior |
|---|---|
| The playhead moves after “the next eight counts.” | Show the captured start. Do not silently follow the new position. |
| An unrelated compile error already exists. | Explain the existing blocker separately from the proposed change. Distinguish an idea from a valid applicable draft. |
| A selection omits the rest of an overlapping group. | Report the limited scope. Ask for the smallest wider check needed to rule out collateral changes. |
| The designer edits while a proposal is being discussed. | Expire the old proposal and compare a new one against the current show. |
| A recording is replaced while the title stays the same. | Treat the old alignment as unverified. Preserve the earlier reference for comparison if permitted. |
| A receiver was present yesterday but is absent now. | Report a dated observation. Never infer current physical output. |
| An operator declines a file or device request. | Preserve the current document and report the declined step. Do not repeat it without a new request. |
