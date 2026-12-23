# What an outside AI app can do today

[Feature map](STUDIO-CAPABILITIES.md) · [How reading works](AI-ACCESS.md#what-5a-does) · [How suggestions work](AI-ACCESS.md#what-5b-does) · [Plan](IMPLEMENTATION-PLAN.md)

This is the 5C record for every row of the feature map. It covers an outside AI app reading the open show and suggesting changes, each with permission. A person applies every change. The chat in Studio takes the same actions from [the same list](../frontend/src/core/abilities.ts).

| Status | Meaning |
|---|---|
| **Supported** | The app can read what the task needs, and suggest it where the task is a change. |
| **Partial** | It can do some of it. The table says what is missing. |
| **Deferred** | It needs information or an operation that is not offered yet. |
| **Person** | It stays in Studio with a person. |

“Topic” means a topic of `studio_inspect`. [access.test.ts](../frontend/src/core/access.test.ts) tests them unless another test is named. No row has been tried by a volunteer. OpenAI's Codex has made drafts. It had to click through Studio for nine tasks that are now operations. Nobody has tried those, or the ones added after them, with a commercial AI app yet. [abilities.test.ts](../frontend/src/core/abilities.test.ts) tries the example of every operation. OpenAI's Codex has read the overview, the performers and the show check of Field Lights. The other topics have not been tried with a commercial AI app.

## Keeping this up to date

[aiCoverage.ts](../frontend/src/core/aiCoverage.ts) names every edit somebody can undo and every field a project saves. Each one lists the actions an AI uses for it, or why it stays with a person. [Its test](../frontend/src/core/aiCoverage.test.ts) reads the edits from the interface and the fields from the saved format, and fails when a new one has no decision. After changing what AI is told, run `npm run abilities` in `frontend`. That writes the list into the helper, and a test fails when it was forgotten.

## Projects, music and timing

| ID | Status | What works, and what does not |
|---|---|---|
| P01 | Supported | A draft can start a show with its name, performers, sections, tempo and length, and prop IDs in order. A person decides whether to save the open one first. |
| P02 | Person | Opening a file. It also ends the app's access. |
| P03 | Deferred | The import report is not shared. |
| P04 | Supported | The overview has length and timing. A draft can rename the show and make it longer or shorter. |
| P05 | Person | Saving. The overview says whether there are unsaved changes. |
| P06 | Person | Recent files and recovery copies are never shared. |
| P07 | Partial | The overview has unsaved state and how much is selected, not which items. Undo stays with a person. |
| P08 | Person | Choosing a mode. |
| T01 | Partial | Topic music has the length, how loud the recording is by beat and where that changes clearly. The recording and its name are never shared. Choosing or removing music stays with a person. |
| T02 | Person | Topic music says where beat one is. Lining it up by ear stays with a person. |
| T03 | Supported | Topic timing has every tempo and meter change. A draft can set or delete one. |
| T04 | Supported | Topic timing has every mark. A draft can add, rename, move or delete one. |
| T05 | Supported | The overview has all four slots, including empty ones. A draft can point a slot at a mark or clear it. |
| T06 | Supported | Topic timing has phrases and moments, what each moment keeps and whether it was checked with the recording. A draft can add, change or delete them. Descriptions of phrases are private, and checking a moment by ear stays with a person. |
| T07 | Partial | A draft that changes tempo lists cue times before and after. What stops lining up is only in Studio. |
| T08 | Person | Adding or cutting time inside a show can cut the recording. Only a person can hear whether the join works. |

## People, props and lighting

| ID | Status | What works, and what does not |
|---|---|---|
| R01 | Supported | Topic performers has everybody. A draft can add, rename and remove people. |
| R02 | Supported | Topic sections has members and colors. A draft can add, change and delete them. |
| R03 | Supported | Topic groups has members and tracks. A draft can make, change and delete groups, or make one for each section. |
| R04 | Supported | Topics performers and lit have prop IDs and conflicts. A draft can give one or number a row of props. A project ID does not prove which board has it. |
| R05 | Supported | Topic props has light counts, strip type, color order, brightness limit and dark lights. A draft can add, change, delete and give out prop types. The app is told never to guess wiring, and the list says what it was not told. |
| R06 | Supported | Topic props has parts and the outline, and topic plans has measured plans with where each light lands. A draft can draw a shape of its own, record a plan and make a prop from it. `studio_look` shows it with numbered lights. |
| R07 | Person | The library belongs to this computer. |
| L01 | Supported | Topic tracks has order, group and flags. A draft can add, rename, retarget, reorder and delete tracks. |
| L02 | Partial | Topic tracks has the flags. A draft can mute and solo. Locking and unlocking stay with a person. |
| L03 | Supported | Topic effects lists effects and their controls. A draft can place receiver effects. |
| L04 | Supported | Topic clips has everything a clip plays, with each layer and blend. A draft can change any of it, and recolor without changing the rest. |
| L05 | Supported | A draft can move, resize, split, copy, clear and delete clips. The clipboard is private. |
| L06 | Supported | A draft can build a sequence and save it. |
| L07 | Supported | Topic sequences has each saved step. A draft can save, rename, change or delete a sequence. |
| L08 | Supported | A draft can place any sequence saved in the show. |
| L09 | Supported | Topic clips has each part and its light count. A draft can light each part or change one, and fit parts to a prop with another light count. |
| L10 | Supported | Topic clips has every keyframe. A draft can use an animation or keyframes of its own. |
| L11 | Partial | Topics clips and lit show who a field effect covers, not when it reaches each prop. |
| L12 | Supported | Topic clips has each later look with its time. A draft can add, move, change and remove them. |

## Drill, rehearsal and equipment

| ID | Status | What works, and what does not |
|---|---|---|
| D01 | Supported | A draft can add a formation from a shape or from where people are. |
| D02 | Supported | Topic drill has every set and its timing. A draft can rename and delete sets, and change when people arrive and how long a move takes. |
| D03 | Supported | Topic positions has everybody at one set when positions are shared. A draft can then place everybody at once, or one person. |
| D04 | Partial | Topic drill has the five longest moves with positions shared, and the time for each. Whether a move works is for the director. |
| D05 | Person | Choosing and matching an imported file. |
| D06 | Partial | A draft can add a set with its name and duration. The New Drill Set window does not take outside drafts. |
| V01 | Supported | With permission, the app can play its draft beside the original in Studio. |
| V02 | Partial | Topic timing and the overview have the cue sheet. Playing the show stays with a person. |
| V03 | Person | The view belongs to whoever is watching. |
| V04 | Supported | Topic lit gives the winning clip, what it covers and why a prop is dark, for every performer at a beat. It agrees with the preview at about 40 moments in each of three shows. |
| V05 | Person | The offline player runs apart from Studio. |
| V06 | Person | Writing a video file. |
| E01 | Supported | `studio_check_show` has every issue, the items it affects and the receiver limits. A show without lighting is never called ready. |
| E02 | Person | Choosing a show.bin to compare. |
| E03 | Person | Writing show.bin. |
| G11, G13 | Partial | `studio_check_show` has stretches without lighting. Hidden clips, field effects and close positions are only in Show review. |
| G32 | Deferred | The simulated remote is not shared. |
| G20, G22 | Person | Field notes are never shared. Choosing a file to compare stays in Studio. |
| E04 | Partial | The cue times, passages and people can be read. Writing the ZIP stays with a person. |
| H01 | Deferred | Receiver status is not shared. Every answer says that real props are unknown. |
| H02 | Person | Uploading. |
| H03 | Person | Light tests. |
| H04 | Person | Firmware. |
| A01 | Person | Keys and providers are never shared. |
| A02 | Supported | Names and positions are separate choices for each connection. [state/access.test.ts](../frontend/src/state/access.test.ts) |
| A03 | Supported | The app can draft, revise and follow a draft. A person applies or declines it. |

## Three checks from the plan

| Check | Result | Evidence |
|---|---|---|
| Review 120 people without leaving anybody out silently | The show review, run sheet and an app's reads each cover all 120. Shortened lists say how many more there are. | [coverage.test.ts](../frontend/src/core/coverage.test.ts) |
| Refuse a duplicate receiver ID | Two performers with one ID block export. Two connected receivers with one ID block the whole upload before anything is written. | [coverage.test.ts](../frontend/src/core/coverage.test.ts) and `TestRefuseChangesBeforeWriting` in [app_devices_test.go](../app_devices_test.go) |
| Explain a device nobody has verified | Studio says which fact is missing: upload mode, identity, firmware version or show format. A prop never seen reads Unknown, not outdated. | [fleet.test.ts](../frontend/src/core/fleet.test.ts) |

One draft holds 96 actions. A single `arrange` places everybody, so 120 people fit in one.
