# PicoLume Studio architecture review

[Implementation plan](IMPLEMENTATION-PLAN.md) · [Discovery and inventories](DISCOVERY.md) · [External access sketch](AI-ACCESS.md)

**Recommendation.** Keep the React and TypeScript editor, Go desktop host and existing receiver format. Start by sharing the editor’s read, draft, review and apply operations. Prove one volunteer task end to end before expanding the Prop Designer or exposing any operations to an external client.

**Scope.** Studio 0.3.0-beta.15 at `7d776b7`, checked against the working tree and the separate firmware checkout at `fe87c19`. This is a source review and local test baseline. The feature walkthroughs describe proposals. No new service, protocol, schema or firmware was installed. The historical 2026 Arduino show provides design reference material, separate from the general receiver’s playback model.

## What happens to a volunteer’s edit today

Follow the request “Give the first trio a blue chase and land on gold at the finale.”

| Stage | Current owner and behavior | Architectural consequence |
|---|---|---|
| Open | [Platform adapter](../frontend/src/platform/backend.ts) selects desktop or web. Desktop stages an archive and validates the show before accepting its audio. [Web opening](../frontend/src/core/openFile.ts) handles archive data locally. [Commands](../frontend/src/state/commands.ts) load the parsed document. | The live editor has unsaved changes and selection context that a file reader would miss. |
| Inspect | [Model](../frontend/src/core/model.ts) holds the show. [Store](../frontend/src/state/store.ts) adds session, selection, playback, undo and dirty state. [Assistant context](../frontend/src/core/aiContext.ts) summarizes the show for a provider. | Capture the current session, revision, cue, trio and time once. A new playhead position should not move a pending request. |
| Plan | [Assistant](../frontend/src/core/assistant.ts) parses a reply, validates up to 96 ordered actions, resolves references, clones the base, applies actions and checks schema and compilation. [Sequence editing](../frontend/src/ui/SequenceEditor.tsx) also uses [sequence operations](../frontend/src/core/sequences.ts) directly. | Useful domain operations already exist. Extract the planning step from the chat parser so a manual action and a provider draft can share validation. |
| Review | [Assistant dialog](../frontend/src/ui/Assistant.tsx) previews a proposed show. Apply compares base object identity and copies a fixed list of ten show fields through an Immer edit. | Consolidate review and commit. Adding another editable field currently requires remembering to update this list. |
| Play | [Playback commands](../frontend/src/state/commands.ts) use the [audio clock](../frontend/src/state/audio.ts), with a performance clock fallback. [Renderer](../frontend/src/core/render.ts) resolves an active clip at a given time. Draft, sequence and [offline](../frontend/src/player/player.ts) previews have their own playback controls. | Candidates should share a time sample and a single local audio source. Isolate candidate rendering from the live document. |
| Save | [Schema](../frontend/src/core/schema.ts) validates project format 2 when parsing. [Recovery](../frontend/src/state/recovery.ts) schedules committed drafts. [Go archive writer](../internal/lumfile/lumfile.go) and [web files](../frontend/src/platform/webFiles.ts) handle project data and audio. | A save, a recovery copy and a library template have different lifetimes. None establishes that a receiver has the show. |
| Export | [Compiler](../frontend/src/core/compile.ts) maps groups, assignments, tempo, clip priority, parts and keys to receiver events. [Browser](../frontend/src/core/binary.ts) and [Go](../internal/showbin/showbin.go) encode v5. [Rehearsal packs](../frontend/src/core/rehearsal.ts) verify project and lighting agreement. | Keep one compiler and test both encoders. A new drawing feature can ship without changing the binary when its playback remains representable. |
| Operate | [Wails host](../main.go) binds the desktop app. [Provider requests](../app_ai.go), [device operations](../app_devices.go), [firmware](../app_firmware.go) and [device service](../internal/device/service.go) have distinct responsibilities. | Keep file decisions, receiver selection, upload, diagnostics and firmware under explicit Studio controls. Preserve browser editing without a desktop service. |

## Findings in delivery order

### 1 · Establish a stable editing boundary

**A draft needs a stable base.** The store already creates a session on document replacement. A drag temporarily replaces the live show during preview, while history advances only on commit. Undo and redo also change the show. The recovery timer’s generation counter serves recovery scheduling. It cannot identify an editor revision for another client.

Add a session-local committed revision. Advance it on material edits, gesture commits, undo and redo. Cancelled gestures, no-op edits, playback ticks, selection changes and ordinary saves leave it alone. A new document invalidates all old drafts. During a gesture or unsaved modal edit, offer the last committed view with a clear status or return busy. Block conflicting application until the edit is resolved.

**The preview and applied result must match.** The [assistant test](../frontend/src/core/assistant.test.ts) exercises undo by replacing the show in a store edit. It bypasses the dialog’s field-copy loop. Extract one guarded commit used by the real dialog and test that exact path. Commit the already reviewed candidate after checking its base, scope and allowed changes. Rebuilding on Apply could generate different IDs. Keep the existing New Drill Set restriction and validate every action before accepting the batch.

**A valid project can still be unplayable.** The assistant currently rejects a compiler error. Zero events can produce no error, yet direct export, [Export dialog](../frontend/src/ui/Dialogs.tsx) and rehearsal packaging separately reject an empty result. Return one readiness assessment with explicit blockers, warnings, event count, key count, byte size and compatibility. Permit incomplete planning documents to be saved. Preserve current assistant rejection behavior during extraction. Define repair operations separately so one unrelated blocker cannot prevent all future fixes.

### 2 · Separate the drawing, installed strip and animation targets

[Prop geometry](../frontend/src/core/props.ts) currently distributes a known count over one path. [Segments](../frontend/src/core/segments.ts) divide that count into contiguous lengths. Profile layouts are copied into sequences and placements. A profile name or matching total is insufficient to identify equivalent lighting across builds.

Introduce three linked records in the project model. The drawing owns units, faces, geometry and landmarks. The installation owns address order, count, observed pins and protected runs. Animation targets refer to those sections or ranges by stable identity. Keep a plan with unknown counts usable before installation. Retain existing playback for unconverted projects. New assignments should show unresolved or unsupported outputs before export.

Version project changes independently of receiver changes. Use a new project format when an older editor could silently drop essential information. Format 2 has a literal version and the parser rejects newer numeric versions. Migrate supported older documents before validating the new model. Keep unmodified originals and a Save As path. Include local profile copies, recovery, web and desktop, rehearsal ZIPs and the offline player in compatibility tests. For the first design release, retain derived geometry with an optional local reference. Embedding pictures later requires archive changes beyond today’s manifest and audio handling.

### 3 · Decide what the selected receiver can reproduce early

Editor playback selects a winning clip per performer. Mute and solo affect this preview. Export includes every track. The field view [samples the shape](../frontend/src/ui/stadium.ts), so it can hide a single-address error. A winning clip cannot generally mix two moving looks. Adding visual controls alone would make it easy to approve an effect that the receiver cannot play.

Use an explicit distinction between **editing preview**, **exported behavior** and **observed hardware**. For a new effect, first check whether native events, segments and keys can express it. If an approximation fits, show the changed result and require an explicit choice. If it cannot fit, retain the editable draft and block that export. Provide diagnostics by effect and time. Never flatten away a protected range or silently substitute a different animation.

The v5 limits are **512 events and 1,024 keys** across the show, with up to 16 keys per animated event. The format has 224 prop addresses. The standard selector covers 1–20. Four cue slots are available. The [2026 exercise](EFFECTS-DESIGNER.md#6--review-the-ai-proposal) illustrates a naive expansion needing 1,716 events in twenty seconds. That estimate makes a feasibility experiment worthwhile. It does not prove every possible v5 representation fails.

Record an early decision for each of the paired climb, moving palette, protected gaps, temporary overlay and moving crossfade. An incompatible format would require coordinated work across compiler, both writers, reader and comparison tools, rehearsal verification, version reporting and firmware. Treat ten dedicated remote buttons as a separate compatibility decision. Neither change belongs in the first editing milestone.

### 4 · Put external AI behind the same operations

The existing Windows assistant is a provider client. Studio has no external MCP server in this baseline. The current context scopes are useful prompt presets. Even a focused selection can include named tracks and profiles. A diagnostic can carry a performer label. Add a separate, permission-filtered result for external consumers. Filter text as well as structured fields.

Start with a local desktop connection, disabled by default. Pair to one Studio window and one session. Explore the [local helper proposal](AI-ACCESS.md) after the in-process queries and review path work. Keep the helper responsible for transport, scope and cancellation. TypeScript owns show semantics. Go owns native integration. Never expose arbitrary Wails calls, filesystem operations, raw store patches, credentials or provider history through the assistant. A cloud-hosted connection is outside the recommended first release.

## Recommended responsibilities

| Boundary | Owns | First proof |
|---|---|---|
| Core queries | Explicit show snapshot, time conversion, scoped inspection, readiness and “why is this lit?” | An unsaved edit is visible in a briefing without changing history. |
| Core planning | Validated, ordered operations on a copy, affected targets, warnings, differences and candidate output | The same finale requested from two entry points produces equivalent playback and bytes. |
| Editor session | Session and revision, active edits, draft lifecycle, local preview, Apply, undo and recovery | A stale proposal cannot replace newer work. One accepted draft is one undo. |
| Runtime and export | Evaluation at a given time, target capabilities, compilation, encoder parity and explicit approximations | A direct seek and continuous playback agree at the same sample time for supported effects. |
| Adapters | Manual controls, built-in chat, future MCP, web and desktop services | Unavailable features are reported accurately. Connection loss leaves editing usable. |

Start with the operations touched by the first milestone. Keep direct manipulation responsive and commit a drag once. Move more workflows to shared operations as they are changed. Avoid a wholesale UI rewrite or a second editor implementation in Go.

## Evidence from the review

Local checks used Windows, Node 24.11.1 and Go 1.27.4. The [Windows CI workflow](../.github/workflows/studio.yml) pins Go 1.25.13 for the packaged build. Local results below do not certify that package.

| Check | Result |
|---|---|
| Frontend type check and existing Vitest suite | Passed. 147 tests across 17 files. The suite runs in a Node environment. |
| Go tests with cache reuse disabled and Go vet | Passed. Five packages tested. |
| Fresh [TypeScript fixtures](../frontend/scripts/write-contract-fixture.ts) generated in an isolated build folder | All five wire payloads and browser binary digests matched the repository fixtures. The [Go contract test](../internal/showbin/contract_test.go) also passed against those fixtures. |
| End-to-end UI, packaged executable, live provider, physical props, radio and volunteer trials | Not exercised. Keep [beta verification](BETA.md) as a release requirement. |

| Fixture | Events | Binary bytes |
|---|---:|---:|
| Field Lights | 21 | 2,932 |
| Light check | 21 | 2,932 |
| Afterglow | 121 | 8,132 |
| Staff | 38 | 3,816 |
| Prism Wings | 38 | 4,236 |

**Decision to make first.** Adopt the [first milestone](IMPLEMENTATION-PLAN.md#phase-1--shared-editor-operations) as a small production change with regression tests. Keep the current project format and receiver output unchanged throughout that milestone.
