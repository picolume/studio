# PicoLume Studio AI discovery

**Implementation planning** — Read the [architecture review and test baseline](ARCHITECTURE-REVIEW.md) and the [phased implementation plan](IMPLEMENTATION-PLAN.md). Start with the live rehearsal briefing and one reversible Field Lights edit. The inventories below remain the reference for volunteer needs.

**[Compare custom effects on the same music](EFFECTS-DESIGNER.md).** The designer wants volunteers to see several looks first. Compare three ways to bring back the shield at 5:15, revise the chosen effect and save it for a new shape.

**[Define animation parts and direct motion](ANIMATION-PARTS.md).** For “make the lights go up,” the designer wants to see a horizontal line sweep up the whole prop first. Compare that with a spark traveling around the arch, then check the paired paths in the 2026 leg.

**Start with [the shape and LED positions](PROP-GEOMETRY.md).** The designer usually knows the shape and dimensions before the strip is installed. Start with a measured drawing, estimate positions, then compare with the installed strip. Widen the practice arch and check what happens to light 31.

**Other starting points** — [Create a layout from a photo, drawing or measurements](PROP-DESIGNER.md). Try the 2026 photo before revealing the wiring notes. Can the volunteer explain which lights sit out of sight and which must stay dark?

**Next, [animate the parts independently](CUSTOM-PROP-DESIGN.md).** Use 4:35–5:35 of the [2026 show](UPDATED-2026.md) to test how Studio handles six electrical ranges, three visible parts and four changes in the music. The [33-scene lighting score](UPDATED-2026-SCENES.md) supplies the reference settings.

**Start with the props for one season.** The designer is the only person who has tried Studio. The application has yet to be used in the field. Prior experience with marching band lighting and remotes informs the design. Every volunteer request in these inventories is hypothetical.

This is a working inventory for discussion. Sources include the designer's account, Studio 0.3.0-beta.15 at `7d776b7` and the sibling firmware at `fe87c19`. [Matching sequences to music](MUSIC-TO-SEQUENCE.md) remains the designer's biggest anticipated teaching challenge. The expected workflow below gives that task context.

## One season from equipment to live sync

| Stage | What the designer expects | What help should leave behind |
|---|---|---|
| 1 · Count and identify props | Roughly 18 large props with standard strips, plus any smaller props. Confirm actual quantities, strip types and independently controlled receivers. | An equipment list with unit counts, IDs, known and unknown LED counts, and which props share a look. Start with prop numbers if names or drill are unavailable. |
| 2 · Define only the layouts needed | Some seasons use the entire strip together. Others need effects on different parts. Smaller props may use different lengths or hardware. | A profile for each distinct build, with a route and named ranges where needed. Confirm data input and part orientation. Skip custom geometry if whole-strip control suffices. |
| 3 · Import the full show recording | Use one full performance as the local timing reference. Confirm the version, first counted beat, later landmarks and tempo changes. | A show timeline with an agreed relationship between recording time and show time. Record uncertain spots. The live band can differ from this recording. |
| 4 · Lay out tracks and sequences | Make groups by lighting purpose. Build and reuse phrases on the large props. Give smaller props separate timing or effects as needed. | A phrase-by-phrase plan showing targets, part behavior, musical hits, gaps and resource use. Check the entire recording across transitions, including intended darkness. |
| 5 · Choose live sync points | Pick recognizable moments throughout the show where an operator can bring all receivers back to the band's position. Prior use has mostly meant one advance button. The preferred direction is ten dedicated cue buttons. | A named, ordered cue list and a separate button assignment sheet for the chosen remote. Flag any unsupported mapping. Rehearse missed, repeated and out-of-order presses before relying on it. |

The same recording supports three distinct decisions. **Musical accents** guide lighting edits. **Rehearsal marks** help someone navigate the project. **Live sync points** are deliberate operator interventions. They can coincide. A volunteer should never need to press a button for every effect change.

**Start the sync discussion with [the 2025 and 2026 programs](SEASON-EXAMPLES.md).** They demonstrate a manual cue list, an automatic show, and an automatic show with optional corrections. A missed press has different consequences in each. The updated 2026 program is the most relevant example for a continuously playing show with occasional live corrections.

### Three layouts to test on paper

| Season example | Group and track plan | What to check |
|---|---|---|
| Whole strips | One Large props group and base track if all large props share the same look. Add subgroup tracks only for exceptions. | One sequence can target the group. The starter's 164 LEDs are an example to verify against the actual build. |
| Named parts on large props | Keep the large group. Give each compatible profile the same named LED ranges. Place a segmented sequence with different effects on each part. | Different part rhythms may require additional shared steps. Check whether moving effects restart at boundaries. See the [worked example](MUSIC-TO-SEQUENCE.md#when-parts-change-at-different-times). |
| Large and small together | Large props use either approach. Give each set of compatible small props its own profile, group and track when its lighting differs. | All groups share show time and sync points. Check independent receiver count and the same musical landing across different strip lengths. |

**Capacity check.** The show format addresses up to 224 prop IDs. The current standard receiver selects 1–20. If 18 large props each use a unique receiver ID, two more unique IDs remain. Eighteen large and three independently addressed small props would require a decision about receiver support before deployment. Count actual addresses before assuming a season fits.

## Four inventories

| Inventory | What it answers | How to use it |
|---|---|---|
| [1 · Existing Studio capabilities](STUDIO-CAPABILITIES.md) | What can Studio and the built-in assistant actually do? | Find the workflow, then see [operating details](STUDIO-CAPABILITIES.md#operating-details-that-affect-handoff) for dependencies, storage, effect controls and limits. |
| [2 · AI capabilities](AI-CAPABILITIES.md) | What would an experienced designer, new volunteer or successor want help with? | Read each request and follow-up aloud. Replace the example wording with the band's language. |
| [3 · Missing Studio capabilities](STUDIO-GAPS.md) | What would it take to meet that need? | Separate existing data that needs to be exposed from new editor behavior, missing records and research questions. |
| [4 · AI access requirements](AI-REQUIREMENTS.md) | What must an assistant know, calculate, preview, change and verify? | Check the minimum information and operator decisions. Challenge anything that asks for broader access than the task needs. |

There are 53 current workflow groups, 53 additional scenarios and 61 shared gaps in this pass. The IDs connect related entries across documents. The [earlier MCP sketch](AI-ACCESS.md) is one possible implementation to revisit after discovery.

### Follow one request across the inventories

> “Can you make those last four counts gold a little earlier?”

1. **Current behavior.** T02–T03 determine the clocks. L06 controls step lengths. L08 controls placement. L10 controls changes within a step.
2. **Intent.** X04 helps a volunteer point to a sound without knowing the beat. Clarify whether the gold should start earlier, reach full brightness earlier or end earlier too.
3. **Gap.** G04 captures the intended moment, G08 redistributes counts, G09 compares the draft with the music and G11 checks whether another layer hides it.
4. **Access.** Inspect only the affected time and targets. Calculate the change, play it locally with permission, verify the remaining phrase and present a single draft. This task does not need a student name, raw audio transfer, a file write or a receiver scan.

## Suggested review order

Start with the designer walking through a prospective season. Later, use a first-time volunteer to catch jargon and a future coordinator to check what will survive handoff. These are proposed reviews.

| Review | Features and scenarios | Decision to record |
|---|---|---|
| 1 · Count and configure props | R01–R07, H01–H04, X12–X13, X17–X18, X28–X39 | Can a volunteer plan from dimensions, account for the installed LEDs and map the build to the parts they animate? |
| 1a · Direct motion on one prop | R06, L04, L09, X40–X45 | Can a volunteer choose a group of lights, switch between a sweep and a path, and revise one occurrence without changing the wiring? |
| 1b · Compare, edit and save an effect | L01–L10, X46–X53 | Can a volunteer compare looks on the same recording, change one detail and reuse an effect without importing last season’s wiring? |
| 2 · Hear the phrase and build it | T01–T04, L03–L10, X01–X04, X19 | How does the full reference recording become a sequence plan with confirmed hits? |
| 3 · Check the field | L01–L02, L11, D01–D06, V03–V04, X05–X07, X11 | When do position, competing layers, protected rests or movement change the intended result? |
| 4 · Call the show | T05, V01–V02, V05, E01–E04, X14–X15, X20–X22 | What happens at each button press, between presses and after a missed cue? |
| 5 · Preserve the work | P01–P08, A01–A03, X08–X10, X16 | What survives next season, who can change it, what stays private and how does someone learn without the original designer? |
| 6 · Demonstrate the 2026 recreation | X23–X27, G33–G37 | Can a volunteer compare a timed scene with the reference, identify an approximation and preserve the approved show through the ending? |

### Evidence to bring

- **Field Lights** for a known 16-count finale, six trios, one background track and four cue slots.
- **A new empty show** for first-time setup and a check that the assistant explains why zero playable events block export.
- **Afterglow** for a 120-person handoff, selective edits and the difference between the format's ID range and standard receiver settings.
- **The 18-prop light check** for explaining RGB order, one-at-a-time identification and the difference between simulation and observed behavior.
- **An approved rehearsal excerpt**, when available, with a pickup, tempo ambiguity or a hit the band cares about. Keep the recording local. A demo cannot establish what real volunteers find difficult.

## First review sheet

Use one copy per observation. Record whether something was witnessed, stated by the designer or merely proposed. “Unknown” is a useful result.

| Question | Initial example to challenge |
|---|---|
| Who needs help, and what did they actually say? | Future volunteer. The designer expects difficulty matching a custom sequence to music. Direct volunteer wording is still missing. |
| What should the audience see and hear? | In the practice exercise, Trio 1 turns gold on reaching Home. Confirm the intended sound with a listener. |
| What must stay fixed? | Other trios, cue D, the end of the show and the original version until approval. |
| Where did the volunteer need coaching? | Observe finding the hit, counting, choosing steps, targeting, listening and revising separately. |
| What evidence would change our recommendation? | If volunteers can mark an accent but cannot choose effects, prioritize creative examples. If they can build steps but cannot judge timing, prioritize auditioning. |
| What would count as success? | The volunteer can explain the timing, revise one boundary, preserve other props and reproduce the idea on another phrase. |
| Which information and permissions were actually needed? | Record any surprising need for more context and whether the same result could use less. |
| What is the decision and who confirmed it? | Open. Record the decision, evidence, reviewer role, date and next test here. |

## Before choosing an implementation

- Walk through at least one normal case, one mistake and one recovery for each high-priority task. Include a rehearsal without internet and a show with no receivers attached.
- Identify the difference between a volunteer needing instruction, a missing Studio feature and an AI task. Prefer an ordinary editor improvement if it would solve the issue for everyone.
- Ask the band which judgments the assistant may suggest, which changes need review and which operations must remain local. Record decisions separately from provisional recommendations.
- Keep new requests connected to their evidence. Reuse the current workflow ID when possible. Give a genuinely new scenario an X number, update inventory 2 and 4 together, then link any shared gaps in inventory 3. Promote a proposed feature to inventory 1 only after checking the shipped behavior.
