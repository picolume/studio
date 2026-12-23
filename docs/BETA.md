# PicoLume Studio beta checklist

Extract the ZIP to a new folder. Run PicoLumeStudio.exe on Windows x64 with WebView2 installed. Open manual.html for the field guide. Keep the previous executable and your original show files. This local build is unsigned.

## Rehearsal checklist

On a separate Windows x64 machine with WebView2, extract to a writable folder and run `./Verify-Studio.ps1` from PowerShell there. It uses a temporary Studio profile, skips receiver discovery and reports the OS, version, self-test result and executable hash. Keep the results with your test notes. Check that player.html opens in a browser with the network disconnected and follows your cues. The self-test cannot verify the native file picker or physical devices.

- Open Field Lights. Play the 32-second score, check the last chord against the return to trios and try cues A through D.
- Edit a clip and wait three seconds. Open Recent & recovery and restore the edit. Save to a new file. Close Studio, reopen the saved project and confirm music, colors, formations and cues.
- Edit a clip and close the window. Choose Cancel, then close it again and choose Save and close. Reopen the show and confirm the edit. Open Project → About Studio and choose Check now.
- Drag a box around several clips, nudge them and delete them. Open the clock beside undo and return to the show as opened. Right-click a clip, an empty place and a track name. Press Ctrl+K and open Preferences. Choose Open the last show I used, restart Studio and confirm that the show returns.
- Right-click the Sweep marker in Field Lights and choose Remove this section. Read the list, choose Remove 16 counts and listen across the join. Save, reopen and check that the music, lights and formations still agree. Undo once and check that the section is back. Add four measures in the middle and listen again.
- Choose Project → Export video and save the whole show at 1080p. Play it in Windows Media Player and on a phone, and check the music against the lights at the start and the end. Start another, choose Stop and confirm that no file is left.
- Open Export and preview the rehearsal ZIP. Extract it, open Run sheet.html and compare cue times with rehearsal playback. Verify that Project.lum reopens with music and that show.bin matches a direct export.
- Open the entire rehearsal ZIP as a copy. Choose Export → Check show.bin and select the extracted lighting file. Confirm an exact match. Edit a clip color and repeat to check that Studio detects the difference. Drop the ZIP or a .lum onto PicoLumeStudio.exe in Explorer and check it opens the correct show.
- Open a copy of an older project. Check every import notice. Compare props, effect order, timing, cues and music with the original. Check the field spacing since the original stores pixel coordinates. Save under a different name.
- For an original profile assigned to all 224 IDs, verify that the roster shows only the expected props. The imported default profile continues to apply to unused addresses. Use Export → Check show.bin with the original export before editing.
- Follow [how to verify 5A](https://github.com/picolume/studio/blob/main/docs/IMPLEMENTATION-PLAN.md#verify-milestone-5a) with an AI app you use. Check that it reads nothing before you choose Allow and nothing after you open another show.
- Follow [how to verify 5B](https://github.com/picolume/studio/blob/main/docs/IMPLEMENTATION-PLAN.md#verify-milestone-5b) with the same app. Check that nothing in the show changes until you choose Apply changes, and that one Undo restores it.
- Choose 18-prop light check and verify the profile on a single receiver. Check RGB and one second of white for the assigned ID. Check the manual eject path on generic USB ports. Power cycle the receiver and verify playback again.
- Repeat with a small group, then all 18. Confirm all IDs, all four cues, event timing and absence of drift through a full run. Load the actual performance sequence afterward and verify it again.
- Keep the previous known working show.bin. To roll back, reopen the previous app with an original project and load that binary onto the receivers. The previous app cannot open the new project layout.

## Release criteria

Before making this the default download, record the Windows version, receiver firmware, strip profiles and results of the physical tests above. Confirm the package on a clean Windows installation. Compare representative original project files. Verify the website preview, download destination, source distribution and signing plan. Keep the prior release available during the transition.

The automated tests compare exported bytes across desktop and web and simulate USB drives and serial ports. The reference project in internal/showbin/testdata/original_project.json covers the 16 effects in the original Studio catalog, overlapping tracks, four cues and a hardware patch. Its expected SHA-256 comes from the original bingen.GenerateFromJSON at af74189. Physical playback, a clean Windows installation and deployment require separate verification.
