# What an outside AI app can do today

[Feature map](STUDIO-CAPABILITIES.md) · [How access works](AI-ACCESS.md#what-5a-does) · [Plan](IMPLEMENTATION-PLAN.md)

This is the 5C record for every row of the feature map. It covers an outside AI app reading the open show with permission. The built-in assistant is separate, and the feature map lists what it can draft.

| Status | Meaning |
|---|---|
| **Supported** | The app can read what the task needs. |
| **Partial** | The app can read some of it. The table says what is missing. |
| **Deferred** | It needs reviewed drafts (5B) or information that is not shared yet. |
| **Person** | It stays in Studio with a person. |

“Topic” means a topic of `studio_inspect`. [access.test.ts](../frontend/src/core/access.test.ts) tests them unless another test is named. No row has been tried by a volunteer. OpenAI's Codex has read the overview, the performers and the show check of Field Lights. The other topics have not been tried with a commercial AI app.

## Projects, music and timing

| ID | Status | What works, and what does not |
|---|---|---|
| P01 | Person | Starting a show replaces the open one. |
| P02 | Person | Opening a file. It also ends the app's access. |
| P03 | Deferred | The import report is not shared. |
| P04 | Partial | The overview has length and timing. Changing them needs drafts. |
| P05 | Person | Saving. The overview says whether there are unsaved changes. |
| P06 | Person | Recent files and recovery copies are never shared. |
| P07 | Partial | The overview has unsaved state and how much is selected, not which items. Undo stays with a person. |
| P08 | Person | Choosing a mode. |
| T01 | Partial | The overview says whether there is music. The recording, its name and its levels are not shared. |
| T02 | Partial | Topic timing has tempo. The offset and estimates are not shared. |
| T03 | Partial | Topic timing has every tempo and meter change. Changing them needs drafts. |
| T04 | Partial | Topic timing has every mark. Changing them needs drafts. |
| T05 | Partial | The overview has all four slots, including empty ones. Changing them needs drafts. |
| T06 | Partial | Topic timing has moments and phrases, without descriptions. It does not say what a moment keeps or whether it was checked. |
| T07 | Deferred | Needs a proposed change to review. |

## People, props and lighting

| ID | Status | What works, and what does not |
|---|---|---|
| R01 | Partial | Topic performers has everybody. Changing the roster needs drafts. |
| R02 | Partial | Sections only appear with names shared. Changing them needs drafts. |
| R03 | Partial | Topic groups has members and tracks. Changing them needs drafts. |
| R04 | Partial | Topics performers and lit have prop IDs and conflicts. A project ID does not prove which board has it. |
| R05 | Partial | Topic props has light counts, brightness limit and dark lights. Chipset and color order are not shared. |
| R06 | Partial | Topic props has part sizes. Routes and wiring are not shared. |
| R07 | Person | The library belongs to this computer. |
| L01 | Partial | Topic tracks has order, group and flags. Changing them needs drafts. |
| L02 | Partial | Topic tracks has the flags. Unlocking stays with a person. |
| L03 | Partial | Topic effects lists effects and their controls. Placing one needs drafts. |
| L04 | Partial | Topic clips has effects, colors and controls. Changing them needs drafts. |
| L05 | Partial | Topic clips has times and tracks. Editing needs drafts, and the clipboard is private. |
| L06 | Deferred | Building a sequence needs drafts. |
| L07 | Deferred | Saved sequences are not shared. |
| L08 | Deferred | Placing sequences needs drafts. |
| L09 | Partial | Topic clips has each part and its light count. Changing parts needs drafts. |
| L10 | Partial | Topic clips has the number of keyframes, not their values. |
| L11 | Partial | Topics clips and lit show who a field effect covers, not when it reaches each prop. |
| L12 | Partial | Topic clips has how many later looks a part has, not their times. |

## Drill, rehearsal and equipment

| ID | Status | What works, and what does not |
|---|---|---|
| D01 | Deferred | Creating a set needs drafts. |
| D02 | Partial | Topic drill has every set and its timing. Changing it needs drafts. |
| D03 | Partial | Topic positions has everybody at one set when positions are shared. Moving people needs drafts. |
| D04 | Partial | Topic drill has the five longest moves with positions shared, and the time for each. Whether a move works is for the director. |
| D05 | Person | Choosing and matching an imported file. |
| D06 | Deferred | Needs drafts. The built-in assistant has this. |
| V01 | Deferred | A local preview is part of 5B. |
| V02 | Partial | Topic timing and the overview have the cue sheet. Playing it is part of 5B. |
| V03 | Person | The view belongs to whoever is watching. |
| V04 | Supported | Topic lit gives the winning clip, what it covers and why a prop is dark, for every performer at a beat. It agrees with the preview at about 40 moments in each of three shows. |
| V05 | Person | The offline player runs apart from Studio. |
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
| A03 | Deferred | Drafts from an outside app are 5B. |

## Three checks from the plan

| Check | Result | Evidence |
|---|---|---|
| Review 120 people without leaving anybody out silently | The show review, run sheet and an app's reads each cover all 120. Shortened lists say how many more there are. | [coverage.test.ts](../frontend/src/core/coverage.test.ts) |
| Refuse a duplicate receiver ID | Two performers with one ID block export. Two connected receivers with one ID block the whole upload before anything is written. | [coverage.test.ts](../frontend/src/core/coverage.test.ts) and `TestRefuseChangesBeforeWriting` in [app_devices_test.go](../app_devices_test.go) |
| Explain a device nobody has verified | Studio says which fact is missing: upload mode, identity, firmware version or show format. A prop never seen reads Unknown, not outdated. | [fleet.test.ts](../frontend/src/core/fleet.test.ts) |

The built-in assistant can make 96 changes in one draft. It cannot place 120 people one by one. A drill import or a preset shape can.
