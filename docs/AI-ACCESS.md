# Opening PicoLume Studio to AI assistants

## Standalone effects in the designer

With **Suggest changes** enabled, an approved MCP client can call `studio_design_effect` to open the effect designer. Use `studio_overview` for the current document and revision. Supply a unique request ID, a name and a complete base design. Optionally include a message and up to 16 layers. The tool schema describes the same controls Studio uses for API designs.

The result includes a version ID, the visible version number, LED count and duration in counts. For a revision send a new request ID and set `parent` to an earlier version ID from the same open designer and connection. Omit layers to inherit them, supply the complete replacement list to change them, or send an empty list to remove them. Retrying an identical request returns the original version without opening another window or adding a copy.

Studio rejects requests during manual editing, placement review or playback of the show. **Play previews** controls automatic strip playback. Only a person can save or apply a version. The tool does not read local edits or API conversations. Disconnecting leaves the preview available locally. Closing the designer ends revisions, and a closed status says nothing about whether a person saved or applied the effect.

**5A and 5B are built.** An AI app on the same computer can read the open show through `studio_overview`, `studio_inspect` and `studio_check_show`. It can also look at a picture of a prop or of the show with `studio_look`. With a second permission it can suggest a change through `studio_propose`, follow it with `studio_draft_status` and play it with `studio_preview`. Access is off until somebody turns it on, and only a person in Studio can apply a change. The choices are listed under [What 5A does](#what-5a-does) and [What 5B does](#what-5b-does). OpenAI's Codex has read the Field Lights sample. Codex has also suggested changes, and what it could not do then has been added. No volunteer has tried either part.

**Planning status** — The rest of this document describes a candidate external interface. Use the [architecture review](ARCHITECTURE-REVIEW.md) and [implementation plan](IMPLEMENTATION-PLAN.md) for the recommended delivery order. The milestones below describe the external connection within that plan. The [four inventories](DISCOVERY.md) track the broader scope.

**Proposal for the Windows desktop app.** Start with a volunteer asking, “I’m covering rehearsal tonight. What do I need to know about this show?” Give them a useful answer from the open project, including unsaved work. Then let them ask for changes they can watch and approve in Studio. Keep the editor fully usable without an AI client.

The [feature map](STUDIO-CAPABILITIES.md) tracks current coverage and proposed access across Studio. The examples below use the existing editor and compiler. Tools and phases beyond 5B are **planned**.

## What a volunteer should be able to do

| Request | What Studio should provide | What the volunteer decides |
|---|---|---|
| “Walk me through the show before rehearsal.” | Duration, cue times, lighting and formation changes, assigned props, export blockers and what remains unverified. | Which section to rehearse and which physical props to check. |
| “Why is prop 7 dark here?” | Trace performer → prop ID → profile → groups → tracks → winning clip at this beat. Check gaps, brightness, solo and hidden tracks. Distinguish a dark preview from an unknown physical fault. | Whether to edit the show or inspect the prop. |
| “Make only the first trio blue and gold for the finale.” | Find the cue and group, draft a targeted overlay, show what it covers and preview the change. | Revise, discard or apply. Save separately. |
| “Which moves are hardest between these two sets?” | List distances in yards, counts and elapsed seconds from the tempo map. Flag missing positions. | Whether the drill is practical and which transition to adjust. |
| “Get a substitute director ready for Saturday.” | Prepare a cue sheet, prop checklist and rehearsal ZIP preview with the lighting file identifier. | Review the included music and project, choose a destination and distribute it themselves. |

### An illustrative rehearsal briefing

For the unedited **Field Lights** starter, the first answer could be as short as this.

> You have 18 props in six trios. The show lasts 32 seconds at 120 BPM. All 18 props have assignments. The lighting compiles with 21 of 512 events and no diagnostics. Receiver connections and physical output haven't been checked.
>
> | Remote | Time | What to watch for |
> |---|---|---|
> | A · Intro | 0 s | Rainbow across the trios. |
> | B · Spectrum | 8 s | Arrive in Line as Prism starts. |
> | C · Sweep | 16 s | Arrive in Chevron. Field Wipe gives way to Chase at 20 seconds. |
> | D · Finale | 24 s | Energy starts in Wave. Everyone reaches Home at 30 seconds. |
>
> To practice the finish, open Rehearse, turn on Loop on cue and choose Finale. This plays the simulation on your computer.

Use [the starter](../frontend/src/core/studio.ts), [tempo map](../frontend/src/core/tempo.ts) and [compiler](../frontend/src/core/compile.ts) for these facts. Never infer readiness from the absence of warnings. A brand new show with zero events cannot be exported even when there are no errors.

### Preserve the designer's intent

Studio can tell the next volunteer **what happens**. Only the team can explain **why**. For each show, capture a few notes alongside the run sheet. A future assistant could read these with permission and point out when a proposed edit conflicts with a note. The current show model has no dedicated handoff notes.

| Ask the outgoing designer | Example of a useful note |
|---|---|
| What musical or visual moment must the lighting hit? | “The gold finish starts when the performers reach Home, four counts before the end.” |
| What can a substitute change? | “Try different colors on Trio 1. Keep the other five trios and cue D as rehearsed.” |
| What should someone check in person? | “Watch from the front sideline and confirm the trio is visible over the background effect.” |

Label these as team instructions or preferences only when a volunteer has supplied them. An AI-generated explanation of design intent should remain a suggestion.

## What 5A does

| Question | Choice |
|---|---|
| How does an app reach Studio? | The app launches `PicoLumeStudio.exe --ai-helper`, which speaks MCP over stdin and stdout. The helper opens a named pipe that only the same Windows account can use, on the same computer, and checks who made the pipe. Nothing listens on a network port. |
| Which show? | One Studio window at a time can be open to apps, and one app at a time can connect. A second window or app is told so. |
| Who agrees? | The first read makes Studio ask. The app's name comes from the app, and Studio says so. Studio shows the title an app gives for people when there is one. A person has two minutes to choose **Allow**. A refusal turns access off. |
| When does it end? | On Disconnect, when another show opens, when Studio closes, or when the app closes. A new show that the connected app suggested and a person opened is the exception. It holds nothing the app did not write, so the app stays connected to it under a new document. The next connection asks again. Permission is never remembered. |
| What is shared? | Times, counts, effects, colors, group membership by number, prop IDs, what each prop is made of, measured plans, how loud the music is and the show check. **Names** and **Positions** are separate choices, on at first, and take effect on the next read. The settings of effects saved in My effects or in this show are included, so the app can reuse them. Their names need **Names**. Studio remembers the choices on this computer, so one that somebody turned off stays off for later apps and shows. While one is off, the answers tell the app that the user can turn it on. |
| Can it see? | `studio_look` gives a picture of one prop with every light numbered, of a plan, or of the show at up to 8 beats. With its waiting draft it shows the show as that draft would leave it. Pictures follow the same choices. Without **Positions** it only gets the strips, and without **Names** they carry numbers. |
| What is never shared? | Phrase descriptions, notes, field notes, saved look notes, the recording and its file name, paths, other projects and AI keys. |
| How are items named? | clip3 or person12, by order in that revision. Saved IDs can come from an import and contain names, so they are never sent. Saved effects are effect1 and so on, and keep that ref for the whole connection, because My effects can change without a new revision. |
| What about long lists? | Up to 50 items a page, fewer when they are large, with the full count on every page. A cursor only continues the same question, revision and sharing choices. |
| What if the show changes? | Every read after the overview gives a document and revision. An old one is refused with `stale_revision`. |
| Limits | Requests up to 256 KB, 120 a minute, 10 seconds for Studio to answer. |

Both protocol styles work. Newer clients send a version with every request (2026-07-28). Older ones begin with `initialize` (2025-11-25, 2025-06-18 or 2024-11-05).

An app that is already running under the same Windows account could also read saved files directly. The permission protects against sharing by accident. It does not protect against harmful software on the computer.

[The answers](../frontend/src/core/access.ts) build every field from a list, so new parts of a show stay private until somebody adds them. [The test](../frontend/src/core/access.test.ts) puts private words in every text field and ID of the 2026 show, reads every topic and page, and looks for them in answers and refusals. The [link and helper](../internal/access) have their own tests. The desktop `--self-test` launches the real helper and goes through asking, an unsaved cue edit, an old revision, every way to edit, make and place that an app once had to click through Studio for, and opening another show.

## What 5B does

| Question | Choice |
|---|---|
| Who allows it? | **Suggest changes** and **Play previews** are separate choices, on at first and remembered, like Names. |
| What can an app suggest? | The operations of the [shared planner](#reuse-existing-code), and a whole new show. Up to 96 in one draft. All of them succeed or none do. They cover props, lighting, people, tracks, drill, music marks and the show, and [the coverage list](AI-COVERAGE.md) says what stays with a person. The tool explains the everyday ones. Topic `actions` explains each of the others with an example. |
| How does it name things? | By refs from the same revision, such as track1 or clip5. A new group, track, sequence or effect goes by the name the draft gave it. Names and saved IDs are refused in the same words whether or not they exist, so guessing reveals nothing. |
| What if a new name is taken? | Studio adds a number. The person sees it in the list. The app is only told while Names is on. |
| What comes back? | Which clips change, go or get covered, how many performers that reaches, cue times, limits and new problems, before and after. The list in words needs Names. |
| Who decides? | A person, in **Draft from an AI app**. The app has no tool to apply, save, export or upload. |
| Can it change a clip or a marker that is there? | Yes. `clip` moves, resizes or changes the track of one clip and keeps everything it plays. `editMarker` renames or moves a marker and keeps its cue. Overlaps are allowed, as when somebody drags a clip, and are reported. |
| Can it shorten a show? | Yes, with `shorten`. Nothing is deleted. Whatever comes after the new end stays in the project and does not play. The list and the answer count it. |
| Can it describe a real prop? | Yes, with `prop`, `editProp` and `plan`. It is told to ask rather than guess. A list item says when it left out the strip type or the color order, because nobody can see those in Studio. |
| Can it use custom effects? | Yes. Topic `customEffects` gives every control of the ones on the timeline and `myEffects` lists the saved ones. `newEffect` makes one, `placeEffect` places one, and a lighting step, part, layer, later look or `relight` can take a design directly. With `keep`, a new effect also joins My effects on this computer when somebody applies the draft. Undo does not take it out of there, and the list says so. |
| Can it start a show? | Yes, with `newShow` as the first action. Later actions build on it in the same draft. The review names the show that would close, says that undo cannot bring it back, and offers to save it when it has unsaved changes. |
| What if somebody is busy? | The draft opens by itself only when no other window is open and the show is not playing. Otherwise a message appears and the top bar keeps an orange button. |
| What ends the wait? | Apply, Decline, a revision, any edit to the show, Disconnect or another show. The app reads pending, applied, declined, superseded or expired. |
| What about a lost answer? | The same request ID with the same content returns the same draft, even after it was applied. Different content is refused with `request_reused`. |
| What if the app closes? | Its draft stays for the person. The next connection cannot read or replace it. |
| Limits | One waiting draft, 10 drafts a minute, 200 in one connection. |

An app can write one or two sentences about its draft. Studio shows them as the app's words, beside the list that Studio works out itself.

Placing one performer needs **Positions**, because an app that cannot see where people stand should not move one. A whole formation does not.

[The planning](../frontend/src/core/appDraft.ts) and [the waiting](../frontend/src/state/appDrafts.ts) are separate. Both the built-in assistant and outside drafts use the [same planner](../frontend/src/core/proposals.ts) and the [same review](../frontend/src/state/review.ts).

## Architecture

**Give Studio one set of operations shared by its built-in assistant and external clients.** Studio already has the domain logic. A local Model Context Protocol (MCP) server would translate tool calls into those operations. Studio would keep ownership of the open show, permissions, validation, preview and history.

```text
Volunteer’s AI app
    │ MCP over stdio
    ▼
Local PicoLume helper launched by the AI app
    │ private Windows named pipe, paired to one Studio window
    ▼
Studio Go backend → typed Wails request and response → editor session
                                                        │
Built-in Windows assistant ──────────────────────────────┤
                                                        ▼
                              Shared TypeScript queries and draft planner
                                     │                  │
                               Read result      Studio review → Apply → Undo
```

Start with the desktop because the active show, playhead and selection are already there. A file-only integration would miss unsaved edits. Automating clicks would couple clients to the current panel layout. Leave Studio Online and the standalone rehearsal player independent. The same pure queries could later inspect an explicitly provided project offline.

For the first release, bundle a helper with Studio so volunteers need no development tools or Studio provider key. Support AI apps that can launch local MCP servers. A cloud-only client would require a separate connection design. See the official [MCP architecture](https://modelcontextprotocol.io/docs/learn/architecture), [transports](https://modelcontextprotocol.io/specification/latest/basic/transports) and [tools](https://modelcontextprotocol.io/specification/latest/server/tools) references.

### Reuse existing code

| Existing entry point | Integration work |
|---|---|
| [`describeShow`](../frontend/src/core/aiContext.ts) | Reuse tempo, selection and movement calculations. Add a smaller summary and filtered detail queries. Overview already includes performers, groups and clips. Selection omits marks and diagnostics. Neither is an access policy. |
| [`interpretReply`](../frontend/src/core/assistant.ts) and [`planProposal`](../frontend/src/core/proposals.ts) | The chat parser, manual finale and structured callers share ordered action validation, a cloned show, the `showSchema` check and compilation. New Drill Set restricts the batch to one arrival. |
| [`compileShow`](../frontend/src/core/compile.ts) and [Export](../frontend/src/ui/Dialogs.tsx) | Share the export readiness check. Preserve diagnostic codes, severity and relevant IDs. Include the zero-event case, byte size, event and key budgets. |
| [Local reviews](../frontend/src/state/review.ts) and [editor store](../frontend/src/state/store.ts) | Both dialogs commit a frozen candidate after checking the session, revision, scope, active draft and pending edits. Extend the permitted fields and tests before allowing changes to performers or audio. |
| [Desktop adapter](../frontend/src/platform/backend.ts) and [Go app](../main.go) | Add a narrow request channel with request IDs, cancellation and timeouts. Route reads to the live editor. Never forward arbitrary Wails method names, script, file paths or state patches. |

The current planner supports **17 operations**. A draft can also start with `newShow`, which [newShow.ts](../frontend/src/core/newShow.ts) handles. The built-in assistant and outside apps can use all of them. The built-in assistant sees saved effects only when the person ticks **Saved effects**. Keep these as ordered actions inside one draft so related changes succeed or fail together.

| Task | Existing operations | Important limits |
|---|---|---|
| Target performers | `group`, `track` | Create a group and a top-priority track. Existing membership and track order need new actions. |
| Edit what is there | `clip`, `editMarker`, `shorten` | Moves, resizes or renames without changing what plays. Nothing past a new end is deleted. |
| Custom effects | `newEffect`, `placeEffect` | Makes one from a full design, or places a saved one fitted to the track's props. |
| Design lighting | `lighting`, `place`, `relight` | Place steps, optionally save a template, repeat one or replace a clip's controls. Respect locks. A replacement can split an existing clip. |
| Design drill | `formation`, `position`, `move` | Set positions in yards and duration in counts or seconds. A new formation can shorten the following move. |
| Time the show | `tempo`, `marker`, `extend` | Set BPM and meter, name a mark and assign a cue, or increase length. Show cue reassignment explicitly. |
| Design a prop | `layout` | Change a profile's parts and optional route. Identify everyone using that profile before review. |

## Small initial tool set

These are proposed tool names and contracts. Return structured results plus a short explanation suitable for a volunteer. Advertise only operations allowed for the current connection. Generate effect parameters and action options from Studio's definitions so clients can discover them.

| Phase | Tool | Input → output |
|---|---|---|
| 1 | `studio_overview` | No arguments → opaque document ID and revision, allowed capabilities, duration, timing, selection, counts, marks with cue times and a compact rundown. |
| 1 | `studio_inspect` | Document ID, revision, topic, optional IDs, beat range and cursor → paged detail for tracks, clips, groups, performers, profiles, sequences, drill, timing or effects. Include only permitted fields. |
| 1 | `studio_check_show` | Document ID and revision → export eligibility, blockers, warnings, informational notes, resource use and affected objects. Receiver verification defaults to unknown. |
| 2 | `studio_propose` | Document ID, revision, request ID, ordered actions, optional explanation and optional prior draft ID → pending draft ID, changes, affected targets, replacements, warnings and budget difference. A revision replaces the draft against its original base. |
| 2 | `studio_draft_status` | Draft ID → pending, applied, declined, superseded or expired. Only report applied after Studio confirms it. |
| 2 | `studio_preview` | Draft ID, optional range in beats and camera → what is playing. Requires playback permission. Playing the show without a draft is not offered. |

### Worked draft for Field Lights

Resolve cue D to beat 48 and Trio 1 to `trio1` from the current show. The following is valid input to today's `interpretReply` after JSON serialization. `studio_propose` takes the same `actions` array with refs in place of saved IDs, such as `group2` for `trio1`, alongside its document and request identifiers. The new track is referenced by its unique name within this batch.

```json
{
  "message": "Give Trio 1 a blue chase for 12 counts and a gold finish for four counts from cue D.",
  "actions": [
    { "op": "track", "name": "Trio 1 finale", "group": "trio1" },
    {
      "op": "lighting",
      "track": "Trio 1 finale",
      "start": 48,
      "steps": [
        { "length": 12, "effect": "chase", "color": "#0077FF" },
        { "length": 4, "effect": "solid", "color": "#FFD700" }
      ],
      "saveAs": "Blue and gold"
    }
  ]
}
```

**Expected review** — Props 1–3 cover the underlying Energy effect from 24 to 32 seconds. They turn gold at 30 seconds. Props 4–18 keep Energy. The original clips stay intact and the candidate gains a reusable sequence. Events rise from 21 to 23, bytes from 2,932 to 3,036 and all four cue times stay the same. No file or receiver changes.

**Local comparison** — In the rehearsal briefing choose D, draft a finale and preview the defaults. Loop 22–32 seconds, switch between Original and Draft, then pause at 0:30. Apply, undo once and redo. The built-in assistant and manual finale share the local review and playback controls. Request tickets are local to the open dialog. An outside app sends its own request identifiers.

## Rules for sharing a live editor

1. **Pair explicitly.** External access starts off. In Studio, choose a window, show and permission level. Restrict the pipe to the current OS user and require a fresh pairing grant for the connection. Show the connected client and a disconnect control. Revoke access on document replacement, disconnect or exit. Do not select the first open window silently.
2. **Limit shared data.** Start with counts and show structure. Allow separate access to roster labels, detailed positions, wiring, audio peaks and receiver status. Tell users a connected AI app may send results to its provider. Filter names from diagnostic text and draft descriptions too. Exclude recordings, paths, credentials, provider history and other projects. Treat imported labels and project text as data.
3. **Pin each request to the right show.** Use `sessionId` as the internal document boundary and add a monotonic revision for edits, commits, undo and redo. A playhead tick does not change it. Capture selected IDs and absolute beats at request time. Reject drafts during unfinished gestures or conflicting modal edits. Recheck the base immediately before Apply.
4. **Make failures recoverable.** Return a stable code, affected IDs when permitted and one next step. For `stale_revision` refresh the overview. For `ambiguous_target` offer IDs. For `locked_track` ask the operator to choose an unlocked target. For `budget_exceeded` show the excess. Never silently retarget, unlock, trim or partially apply. Repeated request IDs must not create duplicate drafts.
5. **Keep irreversible actions separate.** No agent-side Apply or general write tool in the initial design. Studio owns saving, exports and receiver confirmations. Undo restores an editor change. It cannot reverse an upload or firmware installation.

Use zero-based beats, half-open ranges `[start, end)`, milliseconds for machine times and yards for field coordinates. Display measures and counts starting at one. For playback, check track priority, then latest clip start and most recent entry on a tie. Hide and solo affect the editor preview. Export includes all tracks. Use the actual compiler limits, currently v5, 512 events and 1,024 keys. The 224 available prop IDs exceed the standard receiver's selectable range of 1–20.

## Delivery and acceptance checks

| Milestone | What proves it works |
|---|---|
| **1 · Rehearsal briefing** | Build pure read functions first, then pair the desktop helper and exercise all three read tools through a local client. Field Lights reproduces the rundown above. Afterglow produces the standard firmware ID warning. An empty show reports blocked export. Unsaved edits appear immediately. No reads mutate history, start playback, scan USB or call a provider. |
| **2 · Reviewed edits** | Run the worked draft through both assistant paths. Verify identical visible effects and receiver bytes, unchanged base on discard, one undo on Apply, stale draft rejection, duplicate request handling and rejection of invalid actions. Cover all 12 operations with [assistant tests](../frontend/src/core/assistant.test.ts). |
| **3 · Broader editing and simulation** | Add clip timing, batch edits, roster and profile assignment, drill import, music alignment and template management in small groups. Exercise local rehearsal playback. Test the 120-person demo because the current 96-action ceiling cannot position everyone individually in one request. |
| **4 · Handoff and devices** | Prepare run sheet and file reviews. Compare actual exports to the preview. Test receiver summaries with [simulated receivers](../frontend/src/platform/simulatedReceivers.ts), including stale records, duplicate IDs and incompatible firmware. Preserve review and device rechecks in Studio. |

**First volunteer trial.** Hand someone the starter without setup notes. Ask them to find the finale, explain which props change, preview the trio edit and return to the original show. Check whether they can tell what was proposed, what was applied, what was saved and what reached hardware. Use the steps that required coaching to prioritize the next feature.
