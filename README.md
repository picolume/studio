# PicoLume Studio 0.3.0-beta.19

On Windows x64, extract the portable ZIP and run **PicoLumeStudio.exe**, or use the per-user setup program when supplied. Both packages contain the same unsigned editor. The editor, fonts and original demo scores run locally. No account, receiver or development server is needed.

Setup installs to `%LocalAppData%\Programs\PicoLume Studio` and adds a Start menu shortcut. You can also add a desktop shortcut and put Studio in **Open with** for `.lum` files. Windows keeps your existing default. Setup offers to install Microsoft WebView2 if missing. The portable app needs WebView2 already installed.

Close Studio and run a newer setup to upgrade in place. Use **Settings → Apps → Installed apps → PicoLume Studio → Uninstall** to remove it. Keep your shows outside the installation folder. Your projects, recovery copies, effects and preferences stay on the PC.

See **Studio guide** in the project menu for the complete first-show walkthrough. When you open an original Studio file, the import report lists conversion details. Reopen it from the project menu while that document is open.

Closing the window with unsaved changes asks whether to save first. If the window cannot be drawn, Studio shows what happened, makes a recovery copy and offers to restart.

**Project → About Studio** shows the version, the problem log and updates. The log stays in `%AppData%/PicoLumeStudio/Logs` on this computer. Daily GitHub update checks start off in a fresh installation unless you select them in setup. Portable copies default to daily checks. Change this preference or check manually in About Studio. Studio never downloads or installs an update by itself. See the [privacy policy](https://picolume.com/studio/privacy/).

## Build a drill

Choose **Formation → + New Drill Set**. Start from the previous set, copy any set, choose a preset or use the current positions. Drag dots in the preview and enter an arrival beat and duration in counts or seconds. Studio flags occupied beats and warns if it will shorten the following move or extend the show. On Windows, **Generate with AI** opens a proposal for this set with your chosen timing.

The field in **New Drill Set** scales with the window. Scroll over the field to zoom, drag open space to pan, and choose **Fit** to see the whole field. Shift-click to select multiple performers, then drag them together. Select one performer to enter exact X and Y coordinates in yards. Arrow keys nudge by a tenth of a yard. Hold Shift to nudge by a yard.

The formation timeline follows the soundtrack. Click a blue set to jump to it, drag its name to retime the arrival, or drag the left edge of a green move to adjust its duration. Use **Preview** to watch the move. Switch to **Sequence** to return to lighting tracks.

## Optional AI help on Windows

Open **AI** beside Undo and choose how to use it. **Chat in Studio** needs an API key, or a local Ollama model. **Use your own AI app** connects Claude Code, Codex or another app that supports local MCP servers, and needs no key. Switch between them at the top of the window. After that, **AI** opens the one you used last.

### AI effect designer

**With your own AI app**, connect through **AI → Use your own AI app** on Windows and allow **Suggest changes**. Ask “Design a blue comet with a faint gold pulse in the PicoLume effect designer.” Leave the designer open and ask the same app “Make the blue trail twice as long and keep the gold pulse.” Each revision appears as a new version. Compare, fine-tune, save or place it in Studio. Only versions sent by that app can be revised over MCP. Studio needs no provider key for this workflow.

On Windows, open **AI** and choose **Chat in Studio** if prompted. Once the assistant is enabled, choose **Effects → New custom effect → AI effect designer** or open the designer from the chat welcome screen. Try **Crosscurrents** to see two color patterns travel in opposite directions. Use **Fine-tune** to edit the base and up to 16 layers locally. You can isolate a layer, edit its colors, timing and blend, or add another one. Save the complete effect or place it as one clip.

For generation, choose an API provider, enter its model ID, save your key and enable AI. This uses the same cloud settings as Chat in Studio. Each generation sends your description, LED count, duration, any pending clarification exchange and, for revisions, the selected effect and its layers to that provider.

Click the model name to change **Reasoning effort** where supported or **Output token limit**. Choose **Use settings** to save the choices for that provider. The default cloud limit is 16,384 tokens. Ember starts at Medium reasoning. Select Provider default to let the model choose. The limit can include reasoning and visible output. Higher settings can increase wait time and cost.

Watch the designer reply while the current preview keeps playing. Suggested replies fill the message box so you can edit them before sending. Each version includes an explanation and revisions list the actual setting changes. **Compare** plays both strips on one clock. **Restore** selects the earlier version and keeps the newer one available in the conversation. Expand **Usage** for reported tokens and an estimate if you entered rates.

Describe a look and choose **Generate effect**. Pick a version to play it or use it as the starting point for a revision. **Save to My effects** keeps that version for other shows. For placement, choose a group for a new top track, or choose an existing track to replace lighting in the selected range. Set the start beat and duration, then choose **Preview in show**. Switch between Original and Draft. **Apply changes** places the effect in one undoable edit.

### Chat in Studio

Choose OpenAI, Anthropic, Google or Meta Model API. Enter a model ID from your provider’s current model list and the matching API key. Choose **Save key**, then **Test connection** and **Enable AI**. For Ollama, run a local model on port 11434 and enter its installed model ID. Chat in Studio starts off and is unavailable in Studio Online.

Try “Give the next 16 counts a blue chase and a gold finish, then save it as Ocean.” Review the effects and overlap notices, play the preview, ask for a revision, or discard it. **Apply changes** makes one undoable edit. The assistant can also propose formations and movement times, exact performer positions, groups and tracks, prop layouts, animation keyframes, tempo changes, a longer or shorter show, moved or resized clips, custom effects and rehearsal cues. Ask for a new show to get one with performers, sections and prop IDs in place. Opening it closes the current show and cannot be undone, so Studio offers to save first. The assistant cannot operate receivers or save files.

**Send** shares your prompt, recent conversation, pending draft and the chosen show context with the selected provider. Overview includes roster labels, lighting, movement summaries and music peaks. Selection narrows clips and performers while retaining track, profile and timing information. Full show adds positions, wiring paths and sequence details. Tick **Saved effects** to share the names and settings of effects in My effects and this show, so the assistant can place them. Audio files stay on the PC. Change context or use **Clear** for a fresh conversation.

Cloud requests including connection tests may incur charges. Enter optional USD rates per million tokens for an estimate based on reported usage. Keys are stored in Windows Credential Manager. **Disable assistant** leaves saved keys available for later. Choose **Remove key** for each provider to delete its local credential.

### Use your own AI app

**AI → Use your own AI app** lets an AI app on the same Windows computer answer questions about the open show, including unsaved edits. The app must support local MCP servers. The window has a command to copy for Claude Code and Codex, and settings for other apps.

The local **MCP server** starts automatically. Configured apps connect on their first request without a confirmation dialog. Any program running under your Windows account can use the server, including after you open another show. Click **MCP** in the toolbar to see connected apps, change sharing or **Turn off** the server. Studio remembers your choices across restarts. Names and positions start off for new users. Suggestions and previews start on. Apps may send what they read to their provider. See [what is shared](docs/AI-ACCESS.md#what-5a-does).

With **Suggest changes** on, the app can draft edits. It can describe and draw props, build and change lighting with layers, blends and custom effects, edit people, groups, tracks and drill, mark the music and start a new show. It can also look at a picture of a prop or of its own draft. The [coverage list](docs/AI-COVERAGE.md) says what stays with a person. Each draft opens in Studio with a list of changes and a comparison. Nothing changes until you choose **Apply changes**, and one Undo takes it back. Opening a new show cannot be undone, so Studio offers to save the open one first. The app cannot apply, save, export or upload anything. See [how suggestions work](docs/AI-ACCESS.md#what-5b-does).

## Start with 18 props

The editor opens on **Field Lights**, a 32-second sequence with one **All props** track and an original 120 BPM soundtrack. Press **Space** to play. The six trios move into a line, a chevron and a wave, then return home on the final chord. Open **Formation** to adjust each move or **Soundtrack → Replace** to choose your own music.

The six triangles run from prop 1 on the left to prop 18 on the right. Click **+** beside Tracks and choose **Trio 1** through **Trio 6** under **Target group** to layer a separate effect over three props.

Choose **New show** from the project menu for the same layout with an empty timeline. Change the performer or section counts to start with a different roster. **18-prop starter** reopens the example.

## Inspect the current show

Open **Project → Rehearsal briefing** or choose **Rehearsal briefing** in **Rehearse**. The briefing includes unsaved edits. Select **D** in Field Lights to see Energy on all 18 props at 0:24 without moving the playhead. Choose **At playhead** for a fresh snapshot of the current preview.

**View export checks** lists issues with the receiver file. Muting and soloing tracks affect the preview only. Check the actual lights and receivers separately.

### Preview a finale

In the briefing, select **D → Draft a finale from cue D → Preview finale**. Field Lights defaults to Trio 1. Choose **Strips** and press **Play**. Switch between **Original** and **Draft** while the music plays. In the draft, props 1–3 chase blue from 0:24. Choose **Pause at 0:30.00** to see them turn gold. The other 15 props keep Energy.

The finale and assistant previews start with your selected camera and active timeline loop. Without a loop, playback starts up to two seconds before the change. For Field Lights, set **From** to 22 and **To** to 32 seconds. Toggle **Loop** to play once. Previewing pauses editor playback and leaves the timeline position and loop intact. If the soundtrack is missing or muted, you can still compare both versions in **Silent preview**.

Use **Adjust finale** to change the group, colors, names or counts. **Discard draft** returns to the briefing with the show unchanged. **Apply changes** adds the reviewed top track, its clips and a reusable project sequence in one edit. It pauses playback at the cue. Press **Ctrl+Z** to undo the entire finale. Save the project separately to keep it. This workflow works without an AI account.

## Add or cut measures

Right-click the timeline and choose **Insert time here** or **Remove time from here**, or open **Project → Insert or remove time**. Clips, markers with their remote cues, drill sets, tempo changes and the music map after that point move together. Studio lists every marker, cue and set that is lost, and every move with fewer counts, before anything changes. One undo restores it all.

The recording can be cut or paused in the same place. Studio stores where the pieces go and leaves the music file whole, so the cut can be undone and older versions stay intact. It works for recordings of up to 20 minutes. A show with a cut recording is saved as format 3. Format 3 development builds from before this feature ignore the cut and play the wrong part of the music, so do not use them with such a show.

## Pack for rehearsal

Open **player.html** in a modern browser for a standalone, offline rehearsal view. Use Open show for a rehearsal ZIP or a current .lum, then select a mark and press Play. The player follows the audio clock and includes half and three-quarter speed, section looping, labels, three camera views and the Field Lights example. Switching away pauses playback. Music changes pitch at reduced speed. The player previews all tracks as exported and does not edit projects or connect to receivers.

Use **Open show** to open a rehearsal ZIP as an editable copy. On Windows, drop a .lum file or rehearsal ZIP onto PicoLumeStudio.exe in Explorer. Opening a pack compares the enclosed show.bin with a fresh compilation before switching shows. If it fails, extract Project.lum separately to investigate. Studio regenerates the run sheet from the project and ignores the supplied HTML.

Use **Export → Check show.bin** to compare a standalone receiver file with the current show. Studio identifies differences in prop settings, lighting events and remote cues. A match covers the receiver bytes only. It cannot confirm physical playback, music or formation positions.

**Project → Show review** goes through the show passage by passage. It lists what every prop shows and points out props nobody lit, clips hidden under other clips, props a field wipe misses and crowded formations. Write what to look for in each phrase and how it differs from the design. These notes appear on the run sheet and are not sent to the assistant.

**Project → Practice the remote** shows what happens when a cue is missed, early, late, repeated or stopped, and lets you try the buttons with the music. It follows the remote and receiver programs without using either.

**Project → Handoff** separates what is programmed, what is simulated and what people saw on real props. Write field notes there, compare the show with an earlier ZIP or .lum file, and go back to that version if you need to.

Use **Export → Preview rehearsal ZIP** for a printable run sheet, the editable project with music and the matching receiver file. Extract each pack into a separate folder. The run sheet includes the lighting file identifier, remote cues, prop checklist and front-sideline formation diagrams. Packing a show leaves the current save location and undo history alone.

**Project → Export video** saves the show, one section or the current loop as an MP4 with its music, at 720p, 1080p or 4K and 30 or 60 frames a second. Every frame is drawn at its exact time, so a slow computer takes longer and still makes the same video. It shows what the props are told to play, so hidden tracks are included. It works in Studio for Windows and in Chrome or Edge. If a computer cannot make videos with sound, Studio says so in that window. Windows N editions may need Microsoft's Media Feature Pack.

## Try the full band demo

Choose **Full band demo** from the project menu to open **Afterglow** during **Bloom**, with 120 performers in the Wings set. Press **Home** then **Space** for the full 48-second show. Press **F** for a field-only view and **Esc** to return.

1. Click a lit prop in **Sequence**. Its active clip opens in the inspector. Change its color and scrub the waveform. The sun button at the top right of the field toggles prop glow in Stadium and Overhead without changing the show. Switch the camera to **LED strips** for a closer look at each sequence.
2. Open **Effects** and click an effect to see it move. Drag it onto a track, or press **Enter** to add it at the playhead. Your own effects are at the top. Choose **Sequences** to build and reuse your own sequences.
3. In **Formation**, enter a beat and choose a shape, or select a performer to enter field coordinates in yards. Shift-click to move several together. A change between existing sets creates a new set. Under **Transition**, choose a pair of formations and enter move counts or seconds. **Preview** plays the move and stops at the arrival beat. Stage a **Prism** or **Field Wipe** clip to turn the positions at its start into a spatial lighting pattern.
4. In **Rehearse**, choose a cue to start playback there. **Loop on cue** repeats the section through the next marker. These controls run the local simulation.
5. **Save** creates an editable `.lum` with the music. **Export** checks the compiled event budget, cue assignments, hardware and overlaps, then writes the receiver's `show.bin`. Afterglow uses 121 events and 8,132 bytes on the receiver.

## Create your own show

Use the menu beside **PicoLume Studio → New show**. Pick the size of the ensemble, number of sections, tempo and length. Each player starts with a sequential prop ID and a default 164-LED strip. Review **Roster & hardware** before deploying. Groups can overlap. Click a track name to reassign its group or change priority.

* **Soundtrack** imports one local recording. Check the tempo suggestion against the downbeat or tap along. The estimate uses the envelope of up to 90 seconds of music and can pick half or double time. It never changes the tempo without a click. Scrub to the first downbeat and choose **Beat one is at the playhead**. Use **Fit show to music** after adjusting the tempo.
* **Soundtrack** also keeps a music map. Play the recording and choose **Mark a hit here**. A hit keeps its time in the recording, so it stays at 5:10 when you correct the tempo. A phrase keeps its counts. Studio suggests places where the loudness changes. Keep or reject each one. If a tempo change affects the map, Studio shows what moves and what no longer lines up before changing anything.
* **Show settings** edits tempo segments, meter, rehearsal marks and remote slots A–D. Counts start at beat 0. Measure and count displays start at 1. Changing tempo moves clips with their counts. Timecode shows minutes, seconds, and hundredths.
* **Import drill** accepts coordinate text copied from printed sheets and CSV/TSV data. Match labels, check the field preview, and confirm the import. Assign hardware to any newly added players. Drill is a design aid. Receivers only play lighting events.
* **Effects** supports drag and drop. Click an effect to preview it without changing the show. Press **Enter** or choose **Add at playhead** to put it on the selected track. Drag clip edges to trim. Hold Alt to bypass snap. Shift-click clips for batch editing, press Ctrl+A for all of them, or drag a box from an empty part of a track. Hold Shift to start the box on a clip. Drag on the ruler or the soundtrack to move the playhead. Drag the divider above the transport to resize the timeline.
* **Right-click** clips, tracks, markers, the ruler, empty places and the field for more choices. **Ctrl+K** finds any command by name. The clock beside undo and redo lists every change and returns to any of them. **Project → Preferences** keeps the beat grid, field view, volume and what opens at the start on this computer. The footer lists keyboard shortcuts.
* The highest active track wins. Within a track, the latest starting clip wins. Equal starts favor the latest entry. Hide and solo are preview controls. Every track exports.

## Build a custom sequence

In **Sequence**, move the playhead to the first beat you want to light. Open **Effects → Sequences → New sequence**. Choose the target track and starting layout, then select **Continue**. Change each step's effect and duration, then add, duplicate, reorder or remove steps. The preview loops one pass at the show's tempo using the first assigned prop's strip length. Scrub the colored bar to inspect individual moments.

* **Save sequence** keeps the template in this project's library. Save the show to write it to the `.lum`. Older Studio builds may drop the library if they resave the project.
* Choose a target track and number of plays, then use **Save & place**. Confirm any replacement on that track first. A clip cut by the replacement keeps the portions outside the span. Each remaining portion starts its effect again. Undo reverses the whole operation.
* Reopen a template under **Custom** to edit or place it again. Each placement creates independent clips. Editing or removing the template leaves those clips intact.

### Light separate parts of a prop

**Entire strip** starts with one effect across the strip. Choose **Split strip** in the editor to divide it later. **Start from a template** creates two, three or four evenly sized parts, named **Part 1**, **Part 2** and so on. Select a part on the strip diagram. Give it a name and drag the blue dividers, use their arrow keys, or enter the last LED number. LED 1 is at the data input. Split again to add parts. **Merge** keeps the selected part's effects across all steps.

Each step has a shared duration. Select each part to choose its own effect, colors, speed and direction where supported. The layout belongs to the sequence and all target props must match its total LED count. After placement, select a clip and choose **Strip part** in the inspector to edit that instance. Use **LED strips** in the camera menu for a close look.

### Design and reuse a prop

Open **Effects → Sequences → Prop designer**. Start with a preset or draw the route in wiring order. Click points for straight or curved lines, or hold the mouse button and draw. Zoom with the mouse wheel. Drag points, click a line to insert one and run **Test chase** to check direction. LED 1 marks the input. Studio spaces the LEDs by distance along the path. Divide the strip into named parts and set the hardware options. Changing the LED count resizes the parts proportionally.

**Save profile** updates the show and all performers already using this profile. Choose a group under **Assign on save** to apply it to more performers. **Save a library copy** stores an independent snapshot on this device. Open it in another show, assign it, then save the show. Project profiles travel in the .lum file. Library copies stay local to the current Studio or browser installation.

Studio opens **Review hardware change** before a different build leaves lighting behind. It lists clips split for another LED count, clips whose parts sit elsewhere on the new build, clips that start from the opposite end and saved sequences that no longer fit. **Cancel** keeps every build and assignment. **Save without assigning** keeps a new design for later. Studio never resizes a clip for you. The same review covers hardware changes in **Roster & hardware**.

Choose **New plan** to draw a prop before its strip is installed. Leave the LED count, type and color order at **Unknown** until someone confirms them. Enter lengths in inches, feet, centimeters or millimeters, or trace a picture that stays on this device and is never saved with the show. **Save plan** keeps the drawing in the show without assigning or exporting it. Choose **Lights** to list the strip’s runs in signal order, predict or enter their light counts and record measured positions. Studio flags counts that do not fit, overlapping numbers and lights that move to another section. Choose **Motion** to name selections of lights and preview a level sweep or a path across them. Motion is a preview only and does not reach a sequence or show.bin. Once every value is filled in, **Create profile from plan** makes a separate hardware profile and keeps the plan.

Earlier Studio versions refuse to open a show that contains a plan or a profile with light positions from one. To share a show with them, delete its plans, change the route of those profiles to return them to even spacing, and save again.

Choose **New sequence → Use prop profile** to copy the selected track’s part names and boundaries. Studio selects this layout automatically when the profile has multiple parts. Otherwise it starts with **Entire strip**. Existing sequences and clips keep their own layout. When a track has several profiles, Studio previews the first assigned prop. For different strip lengths, use separate tracks.

### Animate an effect

Choose **Add keyframes** on a strip effect in the sequence editor or inspector. Start with a preset or add a key. Drag points horizontally for time and vertically for brightness. Select a key for precise values and choose how it transitions to the next one. Color, speed and width appear when the effect supports them. Time is a percentage of elapsed step duration. The endpoints stay at 0% and 100%. **Clear** restores the underlying static effect.

### Make your own effect

Choose **Custom effect** in the effect list of a step, part or clip. Color, motion and brightness have separate controls, so shortening a trail leaves its speed and colors alone. Drag color stops along the bar and choose whether they follow the path, height, time or the moving head. Set the lap in seconds or counts, then the head width, trail length and levels. Click a light on the preview strip to see where its color comes from. **Put back** returns to the look you opened.

Receivers with firmware 0.4.0 or later play custom effects as previewed. Studio picks the right file format by itself. Earlier Studio versions refuse to open a show that contains one.

### Layer and blend looks

Select a clip or sequence step. Under **Layers**, choose **Add layer** and enter its lights, such as 83–89. A layer can replace what is below it, mix with it, scale its brightness or add light, for the whole clip or part of it. Everything underneath keeps running. The eye and isolate buttons change only your preview. Turn off **In the show** to leave a layer out.

Set **Starts with** to **Crossfade** or **Fade through black** to blend in from the look before, which can keep moving or hold its last frame. **Explain a light** shows every look, layer and blend behind one light at the playhead. Receivers with firmware 0.4.0 or later play layers and blends too.

### Compare looks

Select a clip, choose a part and choose **Compare looks**. Studio sets the passage to include the approach and the ending. Add up to eight looks, press play and switch between them. They share one clock, so the music never starts over. Each look shows whether a receiver can play it and what the whole show would cost.

**Revise** copies B to B2 and leaves B alone. **Take one detail from** borrows one thing, such as color edges, from another look. **Use** puts a look in the show in one undo step and keeps the one it replaced as an option. Only the chosen part's look changes. Options last until you close the show and are not saved with it. In the desktop app you can also ask your AI provider for looks. Its replies are only added as new options.

### Part timing

Select a clip with several parts and choose **Part timing**. Each part has its own row across the neighboring passages. Choose a look and type when it starts or ends, such as 4:37.900, or drag its edge to a marked moment. A climb that finished at its end still finishes there, and parts playing the same thing move together. **New look** starts another look partway through, on its own clock, without restarting the other parts.

Now and Draft play side by side. **What changes** lists every time that moved and which parts look different. An edge on a fixed hit stays put. **Apply** is one undo step. Receivers can play these changes when they use receiver effects.

### Save and reuse effects

The **Effects** panel lists your own effects above the built-in ones:

* **My effects** are kept on this computer and are ready in every show.
* **Saved in this show** travel in the .lum file. Choose the star to keep one in **My effects**.
* **Used here, not saved** are custom effects, split strips and layered clips on the timeline. Choose **Save** to keep one in the show.

Choose **New custom effect** to make an effect in its own window. If the assistant is enabled, select **Open manual editor**. It saves in **My effects** and adds nothing to the timeline. Choose **Edit** on its preview to change it later. Clips already on the timeline keep the effect they have. For any other effect, choose **Edit a copy** or **Make my own version**.

Click any of them to preview it, then drag it to the timeline or press **Enter** to use it. An effect from **My effects** is copied into the show, so the show opens on another computer without it. Later changes to the kept effect do not reach the show. To move effects to another computer, choose **Save to file**, tick the effects and save the `.lumeffects` file. Choose **Add from file** on the other computer. The effects do not have to be saved or kept first. A preview also has its own **Save to file** for one effect. Adding a file never replaces an effect you already have. Studio for Windows and Studio in a browser keep separate lists.

You can also choose **Save effect** in the Inspector, **Save colors** under its color stops, or **Save all parts as one effect** on a clip with parts or layers. Every use is an independent copy. Saving again under the same name adds a version. Open the item to choose which uses to update.

On a prop with a different number of lights, choose whether to keep the lap time or the pace, and whether trails keep their length. For a look with several parts, choose what plays on each part. Studio fills in matching names only. If a saved sequence does not match the prop, choose **Fit to** in the sequence editor. That makes a copy.

### Protect hidden strip

In **Prop designer**, enter **Lights kept dark** for strip that must never show, such as a run behind the frame. Studio and the receivers keep those lights black under everything.

To try the wing design with music and a matching rehearsal ZIP, run `npm run samples -- --designer` in `frontend` and open **Prism Wings.lum** from `build/bin/rehearsal`.

### Receiver compatibility

**One receiver firmware plays every show.** Receiver 0.4.0 plays all existing shows and the ones with custom effects, layers and blends. Studio writes the format a show needs, and **View export checks** says when a show needs 0.4.0. Shows with only built-in effects still play on 0.3.0. Open older .lum projects and export them again. Rebuild older rehearsal ZIPs from their Project.lum files. The remote needs no update.

Each effect supports up to 16 keys, with 1,024 keys per show including repeats. Each part uses one event per step per play, with 512 events for the entire show. When a part changes look partway through a clip, every part of that clip uses another event. Saved templates consume no events until placed.

### Update and test a receiver

1. Save your project. In Windows Studio, open **Receivers → Firmware**. The bundled image targets a Raspberry Pi Pico RP2040 with 2 MB flash and a 1 MB filesystem.
2. Eject the receiver if connected. Hold BOOTSEL while connecting just one receiver. Check the drive letter, choose **Review installation**, then confirm the board. BOOTSEL cannot distinguish a receiver from a remote or another Pico. Installation replaces its program.
3. After restart, hold CONFIG while reconnecting. Verify the physical prop ID and firmware 0.4.0. The board reports these in PICOLUME.TXT. Correct duplicate IDs on the receivers. A drive that cannot play the show blocks the whole batch.
4. In **Light test**, choose a receiver with a hardware profile and a matching USB serial connection, then select the whole strip or a named part. Test the endpoints, run a chase, or sample evenly spaced LEDs. The receiver stops after five seconds, lights at most 16 pixels at once and limits brightness to the lower of the profile cap or 24/255. The show stays on the drive.
5. Switch to **Show** and review all drives before uploading.

For a desktop build with offline installation, run `./build-receiver.ps1` in the Studio directory before building Studio. It uses Arduino CLI, the Pico core and libraries, and the sibling firmware checkout. Builds without the image still support show upload and light tests.

## Compatibility and limits

PicoLume Studio has a new editor, field renderer, formation tools, custom sequences, soundtrack, and browser archive and binary writers. It builds on the local Studio Next project model, legacy importer, tempo, drill, roster, receiver management, and Wails backend. It has no runtime dependency on either sibling project.

* Legacy Studio archives with `project.json` import at 120 BPM to preserve timestamps. Available music clips play as one mix, preserving their timing and volume. Mixes over 20 minutes require a replacement recording for preview. Original field positions are fitted to the field and may need adjustment. Unsupported clips may be omitted. Check the import notices and save a new file. PicoLume Studio writes schema 2 `show.json` archives. Keep originals separate, especially when using new effects.
* The field samples strips and approximates brightness, color, and random effects. The inspector ribbon illustrates an effect independently of playback. Confirm physical appearance on a small set of props before deployment.
* The desktop **Receivers** panel scans attached hardware. Receivers report their physical prop numbers. Review every target before uploading. Studio checks receiver markers, rejects changes and duplicate IDs, and reads back each file. Only identified PicoLume serial ports are eligible for automatic reload. Eject any remaining drives in Windows and reconnect without CONFIG. The receiver ledger lives in the user config directory under `PicoLumeStudio`. No hardware is required for export.
* A show can address 224 props. It can use 512 events, or 2,048 with custom looks. The standard receiver firmware selects IDs 1–20. Use **18-prop light check** to test RGB and each numbered prop. See the included manual for the test sequence. Beat Pulse uses a colored solid and a blackout per full count. Prism and Field Wipe split targets into up to eight position bands. Fix blocking diagnostics before uploading.
* Save explicitly. PicoLume Studio warns when switching documents or closing with unsaved changes. **Recent & recovery** stores five local editing sessions after a short pause, with music. Desktop keeps a previous save for up to five projects in the user configuration directory under PicoLumeStudio/Recovery. Restored copies have no original save path. Browser recovery lives in IndexedDB on this site and device.

On Windows, **Recent & recovery** lists the last eight projects you opened or saved. A normal save checks for external changes before replacing your project. If another editor has saved the same file, use **Save as** and compare the two copies.

## Development

The [Updated Show 2026 volunteer walkthrough](docs/UPDATED-2026.md) and [33-scene score](docs/UPDATED-2026-SCENES.md) examine what Studio can reproduce today and which visual and playback behaviors remain open.

For development planning, see the [architecture review and baseline checks](docs/ARCHITECTURE-REVIEW.md) and [phased implementation plan](docs/IMPLEMENTATION-PLAN.md). The [season workflow and four inventories](docs/DISCOVERY.md), [2025 and 2026 show examples](docs/SEASON-EXAMPLES.md) and [custom sequence walkthrough](docs/MUSIC-TO-SEQUENCE.md) describe the volunteer needs. The built-in Windows assistant is available today. So is the [connection for outside AI apps](docs/AI-ACCESS.md).

For an independent conversion comparison, run `npm run check:migration -- "path/to/old.lum" "path/to/show.bin"` in frontend. Use a binary exported by the original Studio from that project. This checks an in-memory save and reopen, audio entry preservation and the complete receiver output.

The [Milestone 1E receiver study](docs/RECEIVER-FEASIBILITY.md) compares the 2026 lighting reference with v5 playback. Run `npm run check:receiver` in `frontend` with the two source checkouts and toolchain listed there. The experiment uses simulated LEDs and leaves devices untouched.

The same command checks [the receiver firmware](docs/RECEIVER-COMPATIBILITY.md) against released 0.3.0 for existing shows and against Studio's preview for custom looks. `npm run check:speed` estimates its frame time on a simulated Pico. `npm run check:board -- <folder>` compiles it and saves what a [test on a real prop](docs/RECEIVER-COMPATIBILITY.md#test-on-a-real-prop) needs. None of them touches a device.

For the installer, run `./get-nsis.ps1` once to verify and extract NSIS 3.13 under `build/bin`, or provide NSIS 3 on PATH. From a clean Studio Git checkout, run `./release-local.ps1 -Install` to produce the portable ZIP and setup EXE alongside the matching source ZIP, revision, guide, checklist, samples and SHA-256 checksums under `build/bin/release`. Nothing is published.

To build both formats from a working tree or extracted source ZIP, run `./build-windows.ps1 -Install -Installer` followed by `./test-package.ps1`. The `-Install` switch refreshes frontend dependencies. The `-Installer` switch builds setup without installing Studio. After changing only the NSIS script, rerun `./build-installer.ps1` against the existing ZIP. It checks the Microsoft signature on the WebView2 bootstrapper bundled with Wails.

From this directory, use PowerShell with Node 24, npm, Go with toolchain selection enabled, and the Wails v2 CLI. After packaging, run `./test-package.ps1` to verify the archive and run the embedded app with an isolated hidden WebView2 profile. Sample rehearsal ZIPs are in `build/bin/rehearsal`.

```powershell
./build-windows.ps1 -Install
```

Use `./build-windows.ps1 -Package` to create a portable ZIP and SHA-256 checksum. See docs/BETA.md for the release checklist. Subsequent builds use `./build-windows.ps1`. The script checks the frontend, builds the web assets, runs the Go tests, and packages the Windows executable. It selects Go 1.25.13 for the invocation. The installed Wails 2.13 CLI had a static analysis failure with Go 1.27.4. PicoLume Studio uses the Wails 2.11 library pinned in go.mod and a typed runtime adapter. The build skips redundant binding and embed generation.

For browser development, run `npm ci` and `npm run dev` in `frontend`. The web build supports project files, soundtrack playback and binary downloads. USB access requires desktop. Append `?simulate-receivers` to the development URL for a simulated receiver fleet.

Run `npm run test:run` and `npm run build` in `frontend`, then `go test ./...` here. After intentional changes to any demo or compilation, regenerate the cross-language fixture with `npm run fixture` in `frontend`. Tests compare the exact SHA-256 of the browser and Go outputs. `npm run score` and `npm run icon` reproduce the bundled score and app artwork.

The user guide is `frontend/public/manual.html`, with its pictures in `frontend/public/manual`. `npm run build` packs both into one `dist/manual.html`. When a screen changes, run `npm run manual:shots` to walk through the guide in Microsoft Edge and take the pictures again. Add a scene name, such as `npm run manual:shots -- effect`, to retake only part of it.
