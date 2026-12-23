# Prop Designer · From a reference to a working layout

[Season workflow](DISCOVERY.md) · [Animation exercise](CUSTOM-PROP-DESIGN.md) · [Current Studio capabilities](STUDIO-CAPABILITIES.md#operating-details-that-affect-handoff)

**First question for the volunteer — “What do you have to work from?”** Offer a photo, a drawing, measurements or a blank canvas. Let someone combine them and come back later with better information. The person with the design sketch can start before the builder installs a single light.

This is a proposed walkthrough for a first volunteer session. Only the next section describes current PicoLume Studio controls. The 2026 example uses an actual photograph, a separate season preview and reported wiring. No volunteer or hardware trial has been performed for this exercise.

## What you can do in Studio today

1. Open **Effects → Sequences → Prop designer → New**. Keep the reference beside Studio. Give this build its own profile. Check the LED count and hardware settings before splitting the strip. Changing the count later resizes the parts proportionally.
2. Choose **Draw**, click along the route starting at the data input and choose **Finish**. Draw replaces the current path, and **Continue** goes on from its last point. Clicking the first point again closes the shape. **Curved** runs a smooth line through the points, and holding the mouse button draws freehand. Drag a point to move it, click a line to insert one and double-click a point to switch it between smooth and sharp. Turn the mouse wheel to zoom and drag an empty spot to move the view. **Trace a photo or drawing** places a picture under the route. **Mirror route** flips the drawing horizontally. **Reverse path** changes which end comes first. Check the part boundaries separately.
3. Use **Split strip**, then **Split part**. Name each range and adjust **Last LED** at the interior boundaries. For the 2026 example, make six ranges ending at 33, 50, 77, 139, 144 and 164. **Test chase** shows the simulated order.
4. Review **Assign on save** and the number already assigned. **Save profile** updates the project profile for everyone linked to it. Save the show to keep it in the `.lum` file. **Save a library copy** keeps a separate local copy. New sequences can take the profile layout. Existing sequences and clips keep their own copies.
5. If the new build has another LED count, other part boundaries or its data input at the opposite end, **Review hardware change** lists the affected clips, props and saved sequences before anything is saved. **Cancel** returns to the design. **Save without assigning** keeps a new profile and leaves every prop on its current build. Direction is compared from the two drawings, so check a build without a drawing with a light test.

**Before installation**, choose **New plan** instead of **New**. The LED count, type and color order stay **Unknown** until you enter them. A saved plan is never assigned or exported. **Create profile from plan** becomes available once every value is known.

A plan is drawn to size:

- **Draw** by clicking, or enter a length in **Next section** and choose a direction. Lengths such as `36`, `3 ft 2 in` and `914 mm` all work.
- **Curved**, freehand drawing, zooming and moving work here too. A section beside a smooth point follows the curve, so it has no length, direction or lock of its own. Enter **Overall width** or **Overall height** to give the whole piece its real size.
- Select a section to change its name, length, direction or curve. Entering a length locks it. **≈** marks a length that is only drawn.
- Select a corner to enter its position or fix it in place. If a change would break a lock, Studio leaves the drawing alone and offers the locks you can release.
- **Close shape** makes a loop. **Add oval** makes a ring. **Mirror and join** continues one path down the other side. **Mirror copy** makes a separate piece.
- **Trace a photo or drawing** places a picture under the drawing. **Set scale** sizes it from one known distance. The picture stays in the open window and is not saved or sent. Add it again after reopening Studio.

Choose **Lights** to describe the strip on that drawing:

- **Place lights** adds the first run. Add the rest in the order the signal travels. Each run is lights, lights kept dark or plain wire, on the front or the back.
- Enter **Spacing** to predict how many lights fit. Enter **Counted lights** once the strip is cut. Studio then keeps your count and tells you what is left over or does not fit.
- Enter **First number** when the numbering is known. Overlaps and gaps are listed under **Review** and never renumbered for you.
- **Find light** shows where a number lands. Enter where you measured it, then choose **Record position**.
- If a change to the shape moves a light to another section, Studio names it. Choose **Keep** or undo.

Choose **Motion** to see how light would travel:

- **Level sweep** moves a band across the whole prop. Lights at the same height light together. Pick a direction, or drag a white arrow to move the band yourself.
- **Follow a path** moves along the lights in the order you choose. Several paths can move together, or two heads can meet in the middle.
- Click sections, add a named part or enter light numbers to choose who takes part. **Save selection** keeps that choice with the plan.
- After you light the first, middle and last lights on the real prop, mark **Checked on the real prop**. Studio clears the mark if one of those lights moves.

Motion is a preview. It is not added to a sequence or show.bin, and its settings are not saved.

Lights on the back appear as rings. Dark lights are gray. **Create profile from plan** copies every light’s position into the profile. A plan with separate pieces needs runs before it can become a profile.

A hardware profile gives an approximate drawing and an address list. Unless it came from a mapped plan, Studio distributes LEDs by distance along one path. A bend cannot hold a specific address when other lines change length. Changing the route or count of a mapped profile returns it to even spacing. Neither a dark run nor a range named “Keep dark” enforces a blackout, so leave those lights black in each sequence. Profiles have no dimension entry, and neither profiles nor plans have a separate rear view. The built-in assistant can edit named ranges on an existing profile and optionally use a preset route.

## Proposed first session

The designer usually knows the shape and dimensions before installation. Put **Measurements** first for that workflow. The [geometry walkthrough](PROP-GEOMETRY.md) follows a volunteer from a blank drawing through a dimension change and a check against the installed strip.

Choose **New prop → Whole strip** if everything lights together and shape is unimportant. For a custom build, choose **Design layout** and name the build. Let the count stay unknown, as **New plan** already does. A starter count such as 164 should never count as builder evidence.

| On the screen | What the volunteer does | What AI can help with |
|---|---|---|
| **Reference** on the left | Add a source, label the viewing side and mark which way is up. | Explain what can be learned from this source and flag missing views. |
| **Prop** in the center | Mark where light belongs and name the parts in the band's words. | Suggest editable lines, corners and loops. Show uncertain stretches as dashed lines labeled “Check.” |
| **Wiring** below the prop | Point to the data input, then follow each run in signal order. | Number confirmed runs, show gaps or overlaps and highlight the same selection in both views. |
| **Review** on the right | Compare the draft with the build, correct it and choose who should use it. | Summarize what changed, what is still unknown and which props or sequences need review. |

Keep the drawing usable with AI off. Allow zoom, undo, hide reference and reset just the proposed trace. A volunteer can stop at a named sketch, try a conceptual animation or hand the remaining wiring questions to the builder.

## A · Start with a photograph

> “Here’s the prop from the stands. Can we make the lights climb the bent piece and have the oval pulse?”

1. **Choose a picture.** A straight-on view with the whole prop in frame is easiest. Crop unrelated people and surroundings locally. Label the view, rotate it upright and check left and right against a distinctive feature. Add a rear or side picture if available.
2. **Set scale only if useful.** Mark two points a known distance apart on the same face and enter the length and unit. Check a second distance before trusting the scale. If the picture is angled or parts sit at different depths, keep the trace approximate. A single scale cannot correct the whole scene.
3. **Trace the light.** Dim and lock the image. Click the start, bends and end of a line, or fit an oval with handles for center, size and rotation. The volunteer can also ask AI to suggest these shapes. Toggle the trace off and on. Delete reflected light, support poles and stray edges.
4. **Name each shape.** Mark portions that disappear behind the prop. Link another view by identifying the same physical points. If a run cannot be seen, leave it in the wiring list with a missing position. Treat a mirrored rear view separately from the direction of data travel.

**2026 paper walkthrough.** In the original photograph the pipe continues down to the platform. The old preview starts the lit leg at the lower knee. Tracing the whole pipe would make an upward chase appear to start at the floor. Use three points from the knee through the bend to the top, follow the shield outline including its narrow turns, and fit the tilted oval over the eye. Ignore the green wash on the panels.

The old preview uses three leg points, nine shield points and a rotated ellipse. The volunteer could drag those handles and reset the trace. It shows only the front leg run on the picture. **With the picture alone, stop at three candidate shapes.** The old preview’s choice of a starting angle for drawing the eye is no proof of where its first address sits.

## B · Start with a drawing

> “We only have the shop sketch. The two sides should light together, but the dashed line is just a brace.”

1. Add a scan, a snapshot of a paper sketch or a drawing exported as an image. Mark **Rough sketch** or **Dimensioned plan**. Choose the audience side. Check whether the plan shows the back.
2. Trace just the intended lighting paths. Use straight segments for edges, bends for turns and a closed loop for a ring. Keep construction lines, labels and dimensions on the reference. Confirm any labels AI reads from handwriting.
3. For a symmetric design, draw one side and mirror its **shape**. Name the two sides separately or group them for animation. Ask where the strip crosses over and whether the second side starts at the top or bottom. A crossing on paper is only a crossing until the builder connects it.
4. Add dimensions where known. If the drawing is out of proportion, keep the written measurements and label the sketch approximate. Save a planned version. When the prop is built, overlay a photo or add the measured turns to a new revision and compare.

**Result before construction.** A volunteer can try “both sides rise together” on the sketch. Leave the input, counts and connecting wire open until the build is known. A drawing of two sides does not establish whether there is one continuous strip or two independent outputs.

## C · Start with measurements

> “I have a tape measure and a list of where the strip turns. I don’t have a photo.”

Pick a unit and a common origin such as the bottom left as viewed from the audience. For each landmark, enter **right and up from the origin**, or **distance and direction from the previous point**. Show the resulting line immediately. A length alone leaves its direction open. For a loop, enter the center and diameters, then mark the first light and direction when known.

**Practice example, unrelated to the 2026 dimensions.** A builder measures between the centers of independently controlled lights. The pitch is 50 mm. One light sits exactly on the corner.

| Landmark | Right | Up | Builder’s address |
|---|---:|---:|---:|
| Input light | 0 mm | 0 mm | 1 |
| Corner | 0 mm | 500 mm | 11 |
| End light | 300 mm | 500 mm | 17 |

The first span has ten spaces and eleven lights. The second adds six spaces and six more lights because the corner is shared. **17 addresses in total.** If two separate lights straddle the corner, record both. If the measurements describe the frame, ask how far the first and last lights sit from its edges. Keep an estimate separate from a counted total. Several LED packages may respond as a single address.

**Correction exercise.** Change the height to 520 mm. Keep address 11 at the bend and 17 at the end. Flag that ten equal spaces would now be 52 mm. Ask whether the builder measured the frame, spacing or light centers. Let the volunteer undo the edit without affecting the other span.

## Combine the evidence

Use each source for what it establishes. A photograph locates the visible shapes. A dimension describes the distance between specified points. A builder's count establishes the reported addresses. Keep the source and confirmation state beside each fact. When two answers disagree, display both and highlight the affected span.

**One useful AI exchange after adding the 2026 wiring notes**

> **Assistant** — “I can place 115 lights on this view. Your notes account for 164. They put 17 more on the back of the leg and reserve 32 for dark routing. Should I show the return in a separate back view?”
>
> **Volunteer** — “Yes. The back lights should climb with the front.”
>
> **Assistant** — “I’ll group the two runs as Leg. I’ll mark the rear shape approximate until we see it. We can pulse the whole eye now. For a chase around the eye we still need its first light and direction.”

Use one-based inclusive numbering for volunteers. An address is one independently controllable unit. The 2026 notes use zero-based indices internally. The table translates them once.

| In signal order | Count | On the picture | In the proposed show layout |
|---|---:|---|---|
| 1–33 | 33 | Lower knee to top | Leg, front, travels up in address order |
| 34–50 | 17 | Behind the leg | Leg, back, travels down in address order, reverse and match heights for a climb |
| 51–77 | 27 | Routing to shield | Keep black during the show |
| 78–139 | 62 | Shield from bottom around the edge | Shield, keep its measured boundaries when refining bends |
| 140–144 | 5 | Routing to eye | Keep black during the show |
| 145–164 | 20 | Eye oval | Eye, first physical position and direction unconfirmed |

**Check the arithmetic.** 33 + 62 + 20 = 115 placed on the photo. Add 17 active on the back for 132 active addresses. Add 27 + 5 dark addresses for 164 total. A plain connecting wire would contribute zero. Keep all three cases distinct.

If someone changes the shield count to 63 while the eye and total stay fixed, show that the shield would reach 140 and overlap the first dark address. Ask which boundary was observed. Preserve the last accepted layout and the proposed correction until resolved. Never silently resize all the other runs.

## Review and handoff

| Check | What the volunteer should see | If it fails |
|---|---|---|
| **Follow the wire** | Step through the input, every range boundary and the last address. Each address appears exactly once. Distinguish a wire with no LEDs, a dark run and an active run on another face. | Mark the first mismatch. Check count, input and direction before moving geometry. Keep independent outputs separate and flag unsupported hardware. |
| **Try the animation** | Select Leg and scrub the climb. At bottom, middle and top, the front/back pairs are 1/50, 17/42 and 33/34. Fill the active parts and seek through a transition. Both dark runs stay black. | Fix the pairing or part direction locally. Reversing the whole strip would change the other parts. |
| **Check the build** | An operator identifies one physical prop, checks endpoints, color order, turnarounds and intended darkness and records what was actually observed. | Leave untested items open. A virtual chase cannot establish real wiring. A diagnostic that deliberately lights every address cannot demonstrate show blackout. |
| **Share the result** | Review the profile revision, linked props and existing sequences. Assign only to matching builds. Save the show and reopen it without the source picture. | Keep reversed or shorter builds separate. Show which older sequences retained a previous layout before reusing them. |

**Suggested handoff record** — Build name and revision, front and rear orientation, source of each measurement, input and output count, hardware settings, named runs and endpoints, protected ranges, direction of travel, remaining questions, reviewer and date. Label the drawing **Sketch**, the checked arithmetic **Mapped**, and specific tests **Observed on prop …**. A check on one unit does not verify all 18.

**Privacy choice for review.** Keep source pictures local by default. Allow a volunteer to share only points, labels and counts with AI. Before external image analysis, show the exact crop and destination for approval. The saved layout should still work after a reference is detached.

## First volunteer trial

Start with a printed photograph and no wiring notes. Ask someone to show where the climb starts and what they still need from the builder. Then hand them the wiring table. Can they explain all 49 addresses missing from the picture, correct a misplaced corner without changing the counts and demonstrate the climb? Repeat with the rough sketch and the three measured points above, without requiring a picture.

**Recommended first priority.** Test manual tracing, numeric landmark entry and address checks together. Compare a volunteer's own trace with an AI suggestion on the same reference. Record which corrections each required. That will tell us where automatic tracing would actually save time.

**Sources for the exercise.** The separate Band Show workspace contains `combined_show_2026/studio/prop.jpg`, its `index.html` preview with the original trace and `prop-profile.json` with reported wiring and open calibration checks. The photo and historical preview are separate from PicoLume Studio. No physical dimensions were inferred from the image. Continue with [the 4:35–5:35 animation exercise](CUSTOM-PROP-DESIGN.md#3--lay-out-the-minute-against-the-music).
