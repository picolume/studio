# Prop Designer · Draw the build, then place the lights

[Season workflow](DISCOVERY.md) · [Reference photos and drawings](PROP-DESIGNER.md) · [Animating the finished layout](CUSTOM-PROP-DESIGN.md)

**The designer usually knows the shape and dimensions before the strip is installed.** A volunteer should be able to draw a full-size plan, compare routes and estimate light positions before anyone knows the final count. After installation, the same drawing becomes the place to record what was built.

This is a proposed volunteer walkthrough. The square-topped arch below is a made-up practice build. The [2026 check](#check-the-2026-build) uses reported wiring. The controls below are design ideas. For available tools, see [Studio today](PROP-DESIGNER.md#what-you-can-do-in-studio-today).

## Start with the shape

> “The opening is three feet tall and two feet across. I want lights up the left side, across the top and down the right.”

1. Choose **New prop → Design layout → Measurements**. Pick inches, feet and inches, millimeters or centimeters. Set the view to **Audience** and place the origin at the lower left. Allow a sketch or photo underneath. Leave the LED count blank.
2. Choose **Line**. Click the lower left, point up and enter **3 ft**. Continue right **24 in**, then down **36 in**. Choose **Finish**. The second and third lines start exactly where the previous one ended. Leave the bottom open.
3. Name the sections **Left**, **Top** and **Right**. Select either a line or its row to highlight both. Check the width, height and open ends. The volunteer can change units without resizing the drawing.
4. Choose **Place lights**. Ask “Are these the dimensions of the frame or the path the strip will follow?” Keep the frame as a guide if the lights run inside the edge. Trace or offset the strip’s centerline, check how the corners turn and measure along that line.
5. Choose the proposed data input at lower left. Follow the arrows from Left through Top to Right. Drawing order is a convenience. If the builder plans to feed from the other end, reverse the proposed wiring without flipping the drawing.

For this exercise the builder confirms the **strip path** measures 36, 24 and 36 inches. Assume ideal square turns. Real corner bends, connections and lead-ins need their own measurements. The 96-inch route describes the intended path. It does not establish where a particular strip can be cut.

### What stays visible while editing

| Area | What the volunteer sees and changes |
|---|---|
| Drawing | Dimension lines, section names, start arrow, direction and optional LED dots. Zoom to a corner or fit the whole prop. Hide the reference, dimensions or numbers independently. |
| Selected section | Name, face, shape, length, endpoints and which lengths are locked. Show length along a curve separately from straight-line distance. Offer drag handles and typed values for the same edit. |
| Wiring below the drawing | One row per run in signal order. Show connected sections, counts, address ranges, leftover space and unplaced lights. Selecting a dot reveals its address and distance along the strip. Selecting an address finds it on the drawing. |
| Review | Mark values as planned, estimated, counted or observed. Show a before-and-after summary and offer **Keep**, **Cancel** and **Undo**. Allow an incomplete plan to be saved. |

**Three different choices.** A **section** is a piece of the drawing such as Top. A **run** follows a strip through one or more sections. A **part** is what the volunteer animates. The arch can have three sections, one continuous run and either one part called Arch or three independently animated parts. Adding a bend should never create an animation track.

## Place LEDs along the path

Start with **How are the lights connected?** Select all three edges and choose **One continuous strip** for this exercise. Keep spacing going around each turn. For separately installed lengths, mark the end of one strip and the start of the next, then describe what connects them.

Next ask **What do you know about the strip?** Count one independently controllable light as one address. If three physical LEDs always change together, the drawing may show the cluster but it gets one address.

| Available information | Suggested control | What Studio can show |
|---|---|---|
| Only the shape | **Plan route** | Lengths and direction, with an optional illustrative chase. Leave counts and addresses unknown. |
| Spacing or addresses per unit of length | **Use strip spacing** | Enter center-to-center spacing, first center from the start and minimum clearance at the end. Estimate how many positions fit and show both end gaps. Use consistent units. |
| A known total for one run | **Distribute a count** | Mark the first and last centers. Space the remaining addresses evenly along the path between them. Report the implied spacing. If a physical spacing is known, check it before accepting the fit. |
| Counts or observed boundaries by section | **Set section counts** | Give each section a count or its last address. Mark a shared corner once. Show the running total, remaining addresses and any discrepancy with the strip total. |
| Irregular spacing or a known light at a landmark | **Pin a light** | Select a dot or type an address, then place it at a measured point. Estimate only between known positions. Allow every light to be placed by hand if needed. |

Treat physical spacing as fixed once confirmed. A mismatch calls for a decision about the route, offsets, count or build. Stretching a real strip in the preview would hide that decision.

### The volunteer’s first estimate

Choose **Use strip spacing**. For practice, assume independently controlled centers every **2 in**, with the first center **1 in** from the input and at least **1 in** clear at the far end. These are example values, unrelated to the band's standard strip.

| Section in wiring order | Length | First and last centers measured from the input | Predicted addresses | Count |
|---|---:|---|---|---:|
| Left ↑ | 36 in | 1 to 35 in | 1–18 | 18 |
| Top → | 24 in | 37 to 59 in | 19–30 | 12 |
| Right ↓ | 36 in | 61 to 95 in | 31–48 | 18 |
| **Total** | **96 in** | **1 in clear at each end** | **1–48** | **48** |

**Zoom in on the first turn.** Address 18 sits one inch below it. Address 19 sits one inch to its right. The two inches of strip between them go around the corner. No light sits on the corner itself. These are proposed positions until someone checks the build.

### What happens at a joint?

| What the builder reports | How to draw it | How to count it |
|---|---|---|
| The strip simply bends | Keep the two sections joined. | Carry spacing through the bend, including any remaining fraction of a space. |
| One light sits exactly on the corner | Pin the light to the shared point. | Both sections can reference it. Assign it to one part for playback and count it once. See the [17-light example](PROP-DESIGNER.md#c--start-with-measurements). |
| Separate lights sit on either side of the joint | Mark each center and any intervening connector. | Keep both addresses, even when the dots overlap at low zoom. |
| Only connecting wire runs between sections | Draw a dashed link labeled **Wire**. | Zero addresses. Exclude its length from the LED spacing calculation. Start the next section at its own first center. |
| The strip runs behind the frame | Mark the back face and whether the run lights during the show. | Count every address. Protect only the ranges meant to stay black. |
| A second output feeds another strip | Mark a separate input. | Keep numbering separate and flag any unsupported controller arrangement before deployment. |

## Change the build without losing the map

> “The shop widened the top by two inches. Keep both legs three feet tall.”

Select **Top**, keep its left endpoint fixed and change **24 in** to **26 in**. Keep the right leg vertical and 36 inches long. Preview the right leg moving two inches to the right as a unit. If its foot is locked in place, highlight the conflicting locks and let the volunteer choose which to release.

| Same edit, different stage | What the review should say |
|---|---|
| Planning, strip length still open | “The path is now 98 in. With the same spacing and end clearances, 49 positions fit. Left stays 1–18. Top becomes 19–31. Right becomes 32–49.” |
| The builder already has 48 addresses at 2 in spacing | “Keeping the first light at 1 in puts the last at 95 in. That leaves 3 in at the end. Light 31 now falls on Top. Review the boundary before changing the Right part.” |
| The builder already confirmed light 31 on Right | “The new dimensions and the recorded position disagree. Check the route or remeasure light 31.” Retain the observed address and show both versions. |
| Only the reference photograph changed | “The drawing now lines up with the photo. Physical lengths, address ranges and animation targets are unchanged.” |

A volunteer with 48 lights could accept the longer unlit tail or preview centering the run with 2 inches clear at each end. In the centered version, the two corners land on lights 18 and 31. Ask which part owns each corner. Never create a 49th hardware address from a drawing edit.

### Other common edits

| Volunteer action | Proposed behavior |
|---|---|
| Add a bend or split a section | Click the line at the desired point. A split on the existing path preserves all dots. Dragging the bend changes length. Show the effect before accepting. |
| Round a corner or draw an arc | Set a radius or pull the middle of the curve. Show the curved length, check tangent points and warn if the requested radius cannot fit the adjacent lines. Recheck spacing through the turn. |
| Trace an irregular outline | Draw freehand, then compare a simplified trace with the original. Retain pinned landmarks. Adjust individual handles without redrawing the rest. |
| Draw a circle, oval or closed outline | Set center, dimensions and rotation. Mark where the first light sits and which way the numbers increase. **Close shape** joins the drawing ends. The wiring still has a first and last light. |
| Mirror or duplicate one side | Choose the axis and preview the copy. Give it a new name. Carry over the shape and proposed spacing. Leave its actual addresses open. A mirror alone never reverses the existing data path. |
| Cross, overlap or change face | Choose the section by name or cycle through the stacked paths. Show only the selected face when helpful. Require an explicit connection to join crossing lines. |
| Correct one light | Drag along the route or enter a distance. Pin the observed position. Preserve neighboring pins, flag any impossible order or fixed-spacing conflict and show the affected interval. |
| Merge, disconnect or delete | Preview the affected lights, assignments and animation parts. A merge keeps the path unless reshaping is requested. Put displaced addresses in an unplaced list until resolved. Undo restores the prior connections and pins. |

### Placement details that affect what the audience sees

- **Open section.** Eleven centers spanning 500 mm have ten spaces of 50 mm. If the measured ends are frame edges, subtract the two end offsets first. With one light, ask for its location or offer the midpoint as an estimate.
- **Closed loop.** For 20 evenly spaced lights along a complete loop, divide the perimeter into 20 spaces, including the last-to-first gap. Follow distance along the oval. Equal angle steps crowd lights near some parts of an ellipse. If the ends leave a gap, mark that gap and distribute along the occupied open path instead.
- **Irregular section.** If a builder pins lights 6 and 10, place only 7, 8 and 9 between those pins. Confirmed spacing that cannot fit stays flagged. Dragging one pin past another should prompt a wiring review.
- **Dark or empty section.** A strip of 27 protected addresses still consumes 27 positions. A wire with no lights contributes none. A section with no lighting planned can remain a drawing guide.

## Check the 2026 build

Use the [2026 route and wiring table](PROP-DESIGNER.md#combine-the-evidence). The actual lengths and exact positions of individual bends remain unverified. This exercise starts with counts because the historical builder notes are available.

| Volunteer task | What to do in the proposed editor | What must survive an edit |
|---|---|---|
| Draw the leg | Trace from the lower knee through the bend to the top. Assign 1–33 across the front run. Add the back run from the top down with 34–50. | The bend can move without guessing which address sits there. For upward motion, check 1 with 50, 17 with 42 and 33 with 34. |
| Correct the shield | Trace from the bottom along the edge. Set 62 lights across the whole outline, 78–139. Insert a small turn where the trace missed a notch. | Keep all 62 on the shield. Recalculate only estimates between its neighboring pins. Leave 51–77 and 140–144 protected. |
| Fit the eye | Resize and rotate the oval for 145–164. Show 20 provisional positions without repeating the first dot. | A whole-eye pulse is possible with the range alone. Keep the real starting point and direction open before claiming a directional chase matches. |

**Example AI request**

> “Smooth the notch on the shield. Keep the first and last lights where they are and leave the leg and eye alone.”

**Expected review** — Highlight the changed curve and show the old outline faintly. Report how far the estimated positions moved in drawing units if no physical scale exists. Show 62 shield lights before and after, the same endpoint pins and no changes to the rest of the prop. Offer to keep or discard the edit. If the request would move a measured light, ask about that light before changing it.

## Take the plan to the shop

To try motion on the planned or installed layout, [define animation parts and compare directions](ANIMATION-PARTS.md). The 48-light arch becomes a first exercise in making two separated uprights rise together.

1. **Before installation**, produce a dimensioned drawing with input arrows, section lengths, predicted counts, end clearances, face labels and open questions. Label estimates. Mark actual strip cut locations as unknown unless supplied.
2. **After installation**, keep the plan and record the built version. Walk the strip from the input. Enter the first and last addresses at each boundary, measure offsets and pin known landmarks. Compare planned and counted totals. Check for gaps, duplicates, reversed sections and unresolved conflicts.
3. **In Studio**, step through the proposed dots in wiring order, then preview motion by part. Check the same known addresses in the detailed sequence and light-test views. Use the field view to judge appearance at a distance. Save and reopen the layout to verify the pins, parts and counts survived.
4. **On one identified prop**, have the operator check endpoints, turns and direction against the installed lights. Record what was observed. Review affected profiles and existing sequences before assigning to matching builds.

**First volunteer trial.** Give someone the three arch dimensions and no final strip count. Can they draw it, explain why the first bend has no light, widen the top, keep a fixed 48-light strip and find where light 31 moved? Ask them to undo the edit and try the 2026 shield correction. Record where they needed help. These are proposed tests, not field results.
