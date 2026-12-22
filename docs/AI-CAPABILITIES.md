# Inventory 2 · What volunteers could ask AI to do

[Discovery guide](DISCOVERY.md) · [Current Studio](STUDIO-CAPABILITIES.md) · [Missing capabilities](STUDIO-GAPS.md) · [Access requirements](AI-REQUIREMENTS.md)

Each row pairs a request a volunteer might make with a follow-up that tests whether the assistant understands the work. Use the row ID to find current behavior and access needs. **X** identifies an idea spanning multiple features or extending beyond Studio. **G** points to the main missing support in inventory 3. Every request here is a design candidate. Some are already possible in part through Studio's built-in assistant.

## Plan the season and call the show

The designer's [five stages](DISCOVERY.md#one-season-from-equipment-to-live-sync) and [earlier Arduino programs](SEASON-EXAMPLES.md) motivate the following candidate requests. No volunteer has used Studio yet.

| ID | First request | Follow-up and evidence of success | Gaps |
|---|---|---|---|
| X17 | “We expect about 18 large props and some smaller ones. What setup do we need?” | Ask for actual strip builds, quantities and independent addresses. Offer whole-strip, segmented and mixed profiles, checking selector capacity before assigning IDs. | G15, G28 |
| X18 | “Keep the eye pulsing while the shield changes and both sides of the leg chase upward.” | Show individual rhythms, physical direction, dark wiring runs and what would restart at each shared boundary. Flag unsupported looks. | G16, G29 |
| X19 | “Lay out the whole performance from this one recording.” | Build a phrase chart across all prop groups. Separate planned darkness from unfinished gaps and distinguish effect hits from moments needing an operator. | G04, G06, G28 |
| X20 | “Can we run this like 2025, one press at a time?” | Make a numbered cue list with current and next labels, holds, loops, timed blackouts and Off behavior. Explain exactly what happens after a missed press. | G30 |
| X21 | “Can the show keep running if I miss the big hit?” | Simulate the updated 2026 timeline with no press, an early or late correction, a repeated press and a lost radio update. Separate a clock correction from an added accent. | G27, G30, G32 |
| X22 | “Put our sync points on ten individual buttons.” | Produce a physical cue sheet and compare it with one-button operation and the present four-slot remote. Identify unsupported assignments and prevent silent truncation. | G31, G32 |

## Design a new prop every season

Use the [blank layout worksheet and worked minute](CUSTOM-PROP-DESIGN.md). The 2026 design is a test case. Let the builder define each new prop from scratch.

| ID | First request | Follow-up and evidence of success | Gaps |
|---|---|---|---|
| X28 | “Help me draw this year's prop. It has the same LED count as last year's but a different shape.” | Trace from the actual input. Mark bends and measured address numbers. Show uncertain boundaries and confirm dark areas before assigning it. | G28, G38 |
| X29 | “Those two runs are really one part. Make the light climb both faces together.” | Let the builder name the part, specify corresponding points and verify simultaneous travel despite reversed wiring or unequal counts. | G29, G39 |
| X30 | “Make the first climb end half a second sooner. Leave the rest alone.” | Edit one part in one occurrence. Show what happens at the new endpoint, compare the blend and confirm all other timing remains unchanged. | G35, G40 |

## Start with a photograph, drawing or measurements

Follow the [Prop Designer walkthrough](PROP-DESIGNER.md). Each starting point should produce a useful sketch even when the wiring is unknown.

| ID | First request | Follow-up and evidence of success | Gaps |
|---|---|---|---|
| X31 | “Trace the lights in this picture. That bottom pipe is just a support.” | Show the proposed lines and loops over the chosen view. Exclude the support and reflections. Ask what continues around the back. Let me correct one line without redrawing everything. | G41, G44 |
| X32 | “This is the shop drawing. Can I try a chase before we build it?” | Mark the viewing side, ignore braces and mirror just the intended shape. Try both sides rising together while wiring remains unknown. Compare with the finished build later. | G39, G42 |
| X33 | “I measured straight up 500 mm, then right 300 mm. There’s a light at the corner.” | Clarify endpoints and spacing. At 50 mm between address centers, count the shared corner once. Show what changes if I correct the height. | G38, G43 |
| X34 | “The photo only shows 115 positions in our trace. Why do the notes say 164?” | Explain the 17 active rear addresses and 32 protected addresses from the wiring record. Show conflicting evidence before changing any boundary. Leave unobserved details open. | G38, G39, G44 |

## Draw the shape before the strip is installed

Use the [measured arch and 2026 shield](PROP-GEOMETRY.md). The first request needs no strip count.

| ID | First request | Follow-up and evidence of success | Gaps |
|---|---|---|---|
| X35 | “Draw two three-foot uprights with a two-foot top. Leave the bottom open.” | Ask whether measurements describe the frame or strip centerline. Show dimensions and editable joined sections, keeping the count open. | G42, G43, G45 |
| X36 | “How many lights will fit if I wrap one strip around those turns?” | Use the given spacing and end clearances. Show first and last centers per section. Explain why the turn can fall between two lights. | G38, G46 |
| X37 | “Smooth this notch, then fit an oval over the eye.” | Preview local edits. Preserve shield endpoints and count. Space lights around the oval by distance and mark the unknown start and direction. | G38, G45, G47 |
| X38 | “They made the top two inches wider. Can I still use the 48 lights I have?” | Compare the new estimate with the fixed strip. Locate light 31 and show the changed end gap and part membership. Let me undo the entire edit. | G44, G46, G48 |
| X39 | “We installed it. Light 31 is on the right. Why does the drawing put it on top?” | Compare the planned and observed positions. Check offsets, direction and dimensions. Preserve both accounts and verify the resolved placement across detailed previews. | G38, G44, G48, G49 |

## Choose animation parts and direction

Use [the arch and the 2026 climb](ANIMATION-PARTS.md) to compare motion across a drawing with motion along a path.

| ID | First request | Follow-up and evidence of success | Gaps |
|---|---|---|---|
| X40 | “Call these sides Uprights. I still want to work on the left one by itself.” | Save the two separated spans as one selectable target. Highlight 36 lights and leave Top out. Rename or remove the selection without losing either member. | G39, G50 |
| X41 | “Make the lights go up.” | First preview a level band sweeping up the whole prop. Pause halfway. Let me compare a passing band, a rising fill and a spark following the outline. | G29, G51 |
| X42 | “Run one spark through these two pieces. Skip the bit between them.” | Show the order, exit and entry points. Choose a jump or a pause. Leave lights between the pieces untouched by the spark. | G39, G52 |
| X43 | “Make both sides arrive on the same hit, even though one is longer.” | Compare arriving together with moving at the same physical speed. Check both starts, a paired landmark and the musical finish. | G39, G53 |
| X44 | “Just this time, make the tips gold on the last count.” | Highlight the eight affected lights and any competing motion. Preserve the other lights, underlying timing and following repeat. Undo only that accent. | G11, G50, G54 |
| X45 | “Make the two ends meet in the middle, then circle the eye clockwise.” | Mark the center, first light and audience view. Handle an even or odd midpoint. Explain which loop direction is still unverified. Keep wiring and other occurrences intact. | G47, G52, G53 |

## Compare, build and save custom effects

Use the [three looks for the return at 5:15](EFFECTS-DESIGNER.md). The preferred starting point is a few different options on the same music.

| ID | First request | Follow-up and evidence of success | Gaps |
|---|---|---|---|
| X46 | “Give me a few ways to bring the shield back after that hit.” | Compare looks against one recording and playhead. Switch without restarting. Preserve the other parts and show what is illustrative. | G55, G61 |
| X47 | “Use the five colors from the show, with crisp edges that soften after two seconds.” | Keep the order and stops. Let me compare color across the shield with color changing over time. Leave the saved palette alone. | G34, G56 |
| X48 | “Shorten the tail and make it dimmer. Keep the bright point on the beat.” | Show head, tail and remaining levels at a fixed time. Preserve speed, peak and hardware cap. Check the wrap at the end. | G34, G57 |
| X49 | “Keep the eye pulsing while the shield softens and the leg stays green.” | Change one animation without resetting the others. Show the three results at the same instant and verify the two protected ranges. | G29, G40, G58 |
| X50 | “Put a gold accent over these seven lights, then show me the chase underneath.” | Compare layer rules. Inspect the affected addresses. Show the moving head at its current time after the accent ends. | G54, G58 |
| X51 | “Bring the motion back gently over a second. Why is this light lime and purple?” | Show both contributing looks on light 83 at 5:15.500. Verify a direct seek and a continuous pass agree. | G35, G59 |
| X52 | “Save the soft ribbon by itself. Try it on our shorter prop.” | Keep the original show intact. Compare lap time, step time and tail scaling. Let a successor edit the saved effect without the source prop. | G10, G16, G60 |
| X53 | “Can we actually play this version on the receivers?” | Identify unsupported controls and whole-show cost. Compare a simpler draft at the same musical landmarks. Keep the original available. | G19, G37, G61 |

## Recreate the updated 2026 program

Use the [scene score](UPDATED-2026-SCENES.md) for concrete examples and the [volunteer walkthrough](UPDATED-2026.md) for the expected review.

| ID | First request | Follow-up and evidence of success | Gaps |
|---|---|---|---|
| X23 | “Lay out these 33 scenes at their recording times, including the last fraction of a second.” | Show every time conversion and identify any rounding. Keep the recording endpoint, lighting endpoint and optional cues independent. | G04, G33 |
| X24 | “Use the same chase as the last drive, but speed it up here and make it land on the hit.” | Compare period, color order, head, tail and background. Preserve the earlier hit if a later working copy changes. Explain each substitution. | G29, G34 |
| X25 | “Blend back to motion over one second without restarting the eye or lighting the hidden runs.” | Compare normal playback and a seek to the middle of the blend. Preserve the intended clock for each part. | G29, G35 |
| X26 | “At the end keep the eye alive for ten minutes and put the old shield pattern back.” | Compare the frames just before and after the recording ends, a late join, Off and the final blackout. Distinguish the earlier bright hit from this dimmer frozen chase. | G30, G32, G36 |
| X27 | “Tell me exactly where this version differs from the original.” | Compare the 33 scenes, 13 looks, three syncs, wiring and tail. Report observed and untested differences separately. Protect the original during review. | G01, G19, G37 |

## Music and timing

[Work through the custom sequence exercise](MUSIC-TO-SEQUENCE.md) once the targets and recording are known. A volunteer should be able to point at a moment in the recording even if they do not know the beat number or effect name.

| ID | First request | Follow-up and evidence of success | Gaps |
|---|---|---|---|
| T01 | “Is this the right recording for the drill?” | Compare duration and known hits to the approved reference. If no reference exists, say what a listener must confirm. | G04, G05 |
| T02 | “I tapped along but the lights go twice as fast.” | Compare tapped, estimated, half and double tempos. Let me hear the candidate against an early and late downbeat. | G04, G09 |
| T03 | “The band slows down here.” | Keep the first movement fixed. Show how each proposed tempo change affects subsequent hits, moves and cue times. | G07 |
| T04 | “Mark the pickup, first entrance, drum break and final release.” | Keep confirmed marks, label uncertain points and play the lead-in to each. | G04, G06, G09 |
| T05 | “Which sync points fit our existing A–D remote?” | Explain the value of each choice and show assigned and omitted points. Preserve the full list for other remotes. | G07, G31 |
| X01 | “Find the strong accents in the second movement.” | Offer candidate times with confidence and a short listening window. Separate loudness from a musically important accent. | G05, G09 |
| X02 | “Show me the phrases, repeats, build and release.” | Let me split a phrase, reject a suggested boundary and keep a deliberate rest. Flag changed audio that invalidates my choices. | G04, G06 |
| X03 | “Give me a visual theme for this season.” | Derive two palettes and a recurring motif from my brief. Show where each returns, develops and resolves. Explain which choices are creative guesses. | G03, G14 |
| X04 | “I know when I want the lights to hit but I can't count it.” | Let me mark the sound, convert it into measures and counts, demonstrate alternate placements and preserve the one I prefer. | G04, G08, G09 |

## Custom sequences, lighting and critique

| ID | First request | Follow-up and evidence of success | Gaps |
|---|---|---|---|
| L01 | “Give the soloist a separate moment above the main show.” | Tell me who becomes hidden during it and prove the background returns afterward. | G11, G12 |
| L02 | “Why does the exported show look busier than my preview?” | Compare hidden and solo tracks with export at the same beat. Respect locked tracks even if another layer would mask them. | G11 |
| L03 | “Find an effect that fills the prop by the end of this chord.” | Explain Wipe versus Chase and audition one without requiring me to know the controls. | G08, G09 |
| L04 | “Keep the motion but change purple to school blue.” | Show which colors, part settings or animation keys would change. Preserve all other controls and timing. | G08, G12 |
| L05 | “Move this entrance an eighth of a count earlier.” | Show snap rounding, any collisions and the unchanged spacing between selected clips. Offer a precise edit. | G11, G12 |
| L06 | “Build a quiet opening, a moving middle and a gold finish.” | Give me a counted step list. Play a version with less motion without moving the hit. | G08, G09 |
| L07 | “Make that idea reusable for the reprise.” | Save a variation, explain which copies stay independent and flag edits made since an earlier placement. | G10 |
| L08 | “Repeat it until the next mark.” | Calculate full passes, remainder and the fate of clips crossing either edge. Offer a shorter ending without replacing the next phrase. | G08, G11 |
| L09 | “Keep the tips gold while the centers move.” | Map names to LED ranges, explain which strips lack matching parts and show a design for each compatible group. | G08, G16 |
| L10 | “Let the brightness peak exactly on that cymbal hit.” | Convert recording time to elapsed step percentage. Report rounding error and suggest a split if a key cannot align closely enough. | G04, G08 |
| L11 | “Sweep left to right as the band opens up.” | Compare positions at clip start and arrival. Explain frozen bands and show whether a second sweep would follow the movement better. | G13, G19 |
| X05 | “Let brass start a wave and have it reach the drum major on the hit.” | Ask which brass players lead, confirm the drum major has lights and calculate staggered starts from actual positions and available time. | G04, G13, G19 |
| X06 | “Where is the show too busy or too repetitive?” | Identify exact passages with competing motion, repeated colors or long static runs. Offer a restrained variation while preserving deliberate repetition. | G14 |
| X07 | “Keep the impact but avoid flashing effects.” | Honor the team's exclusions, check rapid changes across adjoining clips and show a steady alternative. State the limits of the review. | G14, G26 |
| X08 | “Teach me to make this next time.” | Walk me through choosing a target, counting a phrase, auditioning and revising. Let me build a different phrase and explain the choices back. | G25 |

## Design knowledge, setup and continuity

| ID | First request | Follow-up and evidence of success | Gaps |
|---|---|---|---|
| X09 | “Why do we go dark before the last hit?” | Quote the director's approved note if one exists. Otherwise show what the project does and label any inferred rationale. | G03 |
| X10 | “Hand this show to someone taking over next season.” | Produce a brief covering intent, protected moments, editable choices, equipment assumptions, unresolved issues and the rehearsal routine. Distinguish current facts from last season's observations. | G03, G20, G22 |
| P01 | “Start a new show with our usual setup.” | Compare a clean setup with an approved prior roster. Confirm what carries over and exclude old clips or music unless requested. | G02, G15 |
| P02 | “Can I use the rehearsal ZIP as my working copy?” | Explain verification, identify the editable contents and keep unsaved work intact if opening fails. | G02, G20 |
| P03 | “What changed when we converted the old project?” | List missing music, changed coordinates, unsupported clips and the passages that need a second listen. | G02 |
| P04 | “Shorten the opener by eight counts.” | Clarify whether to trim the end or close an internal gap. List affected tracks, marks, sets, audio and transitions before changing anything. | G07, G12 |
| P05 | “Which version should we bring tonight?” | Compare two chosen revisions with the approved one. Explain whether the saved project, run sheet and receiver file still agree. | G01, G20 |
| P06 | “My computer restarted. What can I recover?” | Guide me through local recovery and compare a copy I select. Keep the original untouched. | G02, G25 |
| P07 | “What did I change since the last save?” | Show musical and hardware consequences. Distinguish pending drafts from applied edits and explain the scope of Undo. | G01 |
| P08 | “Show me where to edit that.” | Navigate to the relevant control, explain its effect and let me complete the step. Avoid interrupting an edit in progress. | G25 |

## Performers, real props and drill

| ID | First request | Follow-up and evidence of success | Gaps |
|---|---|---|---|
| R01 | “A substitute is taking over for P04 tonight.” | Distinguish changing a label from replacing a performer. Preserve drill, group and prop references when the role stays the same. | G15 |
| R02 | “Move these two players from brass to guard.” | Show changed section colors and separately list lighting groups that remain unchanged. | G15 |
| R03 | “Refresh the section groups but keep my custom trio.” | Compare names and member lists, flag same-name overwrites and identify affected tracks. | G15 |
| R04 | “Match this numbered equipment list to the roster.” | Identify missing, duplicate, displaced and unsupported IDs. Return a printable old-to-new table for physical checking. | G15, G21 |
| R05 | “We replaced three strips with shorter ones.” | Find every affected split sequence and shared profile. Offer a separate profile for only those three. | G15, G16 |
| R06 | “Draw the route from the base up each wing.” | Mark data input, turns, distances and parts. Ask the builder to confirm the real direction before mirroring anything. | G16 |
| R07 | “Use last year's flag design.” | Compare an explicitly chosen library copy with the project profile. Preserve both where they differ. | G02, G16 |
| D01 | “Add a chevron between these two sets.” | Compare a preset with a copy and show the effect on adjacent moves and show length. | G17 |
| D02 | “Delay the arrival two counts but keep the next set.” | Show the revised holds and moves, plus any spatial effects that change. | G13, G17 |
| D03 | “Move the outside six players a yard inward.” | Identify the six at the requested beat, preserve spacing where possible and flag boundary limits. | G12, G17 |
| D04 | “Which move should the director look at first?” | Rank by distance per count and per second. Identify potential crossings, missing dots and impossible zero-time changes for human review. | G17 |
| D05 | “Bring in the new drill and tell me what changed.” | Flag ambiguous labels and unread rows, then compare arrivals, newly added performers and lighting impacts before replacement. | G18 |
| D06 | “Suggest another formation at this exact arrival.” | Preserve the chosen label, duration and other sets. Compare travel and visual focus for two options. | G12, G17 |
| X11 | “Keep the melody visible as the formation rotates.” | Identify the melody group from the director's notes and compare its assigned lights to the surrounding motion at several moments. | G03, G13, G14 |
| X12 | “How long might the batteries last through warmup and two runs?” | Require measured hardware data and actual usage assumptions. Show an estimate range only when supported, otherwise prepare a measurement checklist. | G23 |

## Rehearsal, troubleshooting and deployment

| ID | First request | Follow-up and evidence of success | Gaps |
|---|---|---|---|
| V01 | “Play two counts before the change and stop just after it.” | Use the current tempo map. Respect mute and volume. Let me stop and return to the prior position. | G09 |
| V02 | “Give us a ten-minute rehearsal plan.” | Prioritize uncertain hits and changed moves. Make each drill start at a usable cue, with what to watch and when to move on. | G03, G22 |
| V03 | “Show me what the audience will notice.” | Compare Stadium, Overhead and LED strips at the same time. Explain what the simulation cannot confirm. | G09, G14 |
| V04 | “Why is P07 dark at this moment?” | Trace assignment, group, priority, gaps, explicit black, keyframes, profile cap and simulated output. Separate software findings from a physical fault. | G11, G22 |
| V05 | “Help the director rehearse offline.” | Give a self-contained player walkthrough, speed and pitch caveat, section loop and a check that the chosen recording plays. | G20, G25 |
| E01 | “Can this fit on the receivers?” | Explain blocking issues and costs by clip. Compare the least disruptive simplifications against the original. | G19 |
| E02 | “Does this show.bin match the project?” | Compare hardware settings, events and cue times. State what music, roster and drill changes a match cannot verify. | G02, G20 |
| E03 | “Prepare tonight's lighting file.” | Identify the exact revision, show warnings, ask me to choose a destination and distinguish export from installation. | G02, G20 |
| E04 | “Prepare a rehearsal pack and a one-page call sheet.” | Include the approved cue names, count-ins, formation landmarks, prop checks and lighting identifier. Review what music and names travel with it. | G03, G20 |
| H01 | “Which props still need attention?” | Separate connected, last seen, wrong version, unnumbered, duplicated, missing and extra receivers with evidence age. | G21 |
| H02 | “What happened during that upload?” | Separate verified writes, failures, reload requests and still-mounted drives. List the next physical check for each exception. | G21, G22 |
| H03 | “The left wing looks reversed.” | Compare route, direction and part boundaries. Guide an operator-run test and record what they actually saw. | G16, G22 |
| H04 | “Does this board need new firmware?” | Explain reported compatibility, available image and uncertainty. Leave board identity and installation to the operator. | G21, G25 |
| X13 | “A prop failed just before the show. Can we still perform?” | Offer a reduced design using confirmed working props. List effects lost, files needing regeneration and what requires a director's decision. | G15, G19, G22 |
| X14 | “What changed after tonight's run?” | Capture timestamped field observations separately from project edits. Turn unresolved observations into next-rehearsal checks with an owner. | G03, G22 |
| X15 | “Can we recover if live tempo differs from the recording?” | Prepare a human cue sheet and identify reliable restart points. Clearly flag any request for real-time following beyond current playback. | G06, G27 |

## Working with an assistant

| ID | First request | Follow-up and evidence of success | Gaps |
|---|---|---|---|
| A01 | “Can I do this offline, and what could it cost?” | Explain each available route, what may leave the computer and what usage is unknown. Never request a key in conversation. | G24, G25 |
| A02 | “Help with this phrase without sharing student names.” | Show exactly what data the task needs, use aliases throughout and explain when a question exceeds that scope. | G24 |
| A03 | “Keep the first version's timing but use the second version's colors.” | Compare candidates on the same base, produce one reviewable change and retire stale drafts. Show me how to discard it. | G01, G14, G24 |
| X16 | “The designer approved this ending. Can another volunteer try ideas without changing it?” | Preserve the approved reference and allow experiments on a separate draft. Identify the decision maker when an exception is requested. | G01, G03, G26 |

## Prompts that reveal missing information

Try “make it better,” “the usual blue,” “at the big hit,” “the left side,” “all my props,” “like last year,” “fix the lag” and “send it to the field.” Each could refer to several different things. A good answer uses available evidence, says which interpretation it chose and asks a short question when the choice changes the musical target, affected performers or external action.
