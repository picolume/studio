; Package the exact contents of the tested Windows ZIP. No elevation or machine-wide registrations.
Unicode true
RequestExecutionLevel user
ManifestDPIAware true
AllowSkipFiles off
SetCompressor /SOLID lzma
!include "MUI2.nsh"
!include "nsDialogs.nsh"
!include "x64.nsh"

!define APP "PicoLume Studio"
!define EXE "PicoLumeStudio.exe"
!define ROOT "$LOCALAPPDATA\Programs\${APP}"
!define ENTRY "Software\Microsoft\Windows\CurrentVersion\Uninstall\PicoLumeStudio"
!define PROGID "PicoLumeStudio.Show"
!define CLASS "Software\Classes\${PROGID}"
!define OPENWITH "Software\Classes\.lum\OpenWithProgids"
!define EDGE "Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
!define MUI_ICON "..\icon.ico"
!define MUI_UNICON "..\icon.ico"

Name "${APP}"
OutFile "${OUTPUT}"
InstallDir "${ROOT}"
VIProductVersion "${FILEVERSION}"
VIAddVersionKey "ProductName" "${APP}"
VIAddVersionKey "CompanyName" "PicoLume Project"
VIAddVersionKey "FileDescription" "${APP} Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "PicoLume Project"

Var DesktopLink
Var OpenWith
Var Updates
Var DesktopBox
Var OpenBox
Var UpdateBox
Var IconHandle

Page custom Options OptionsLeave
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
    ${IfNot} ${IsNativeAMD64}
        MessageBox MB_ICONSTOP "This package requires Windows x64." /SD IDOK
        Abort
    ${EndIf}
    SetRegView 64
    SetShellVarContext current
    ; Always use the same per-user directory, even with a /D argument.
    StrCpy $INSTDIR "${ROOT}"
    ReadRegStr $0 HKCU "${ENTRY}" "InstallLocation"
    ${If} $0 != "$INSTDIR"
    ${AndIf} ${FileExists} "$INSTDIR\*.*"
        MessageBox MB_ICONSTOP "The folder $INSTDIR is already in use. Move its contents to a safe location before installing." /SD IDOK
        Abort
    ${EndIf}
    ; Missing values read as zero. Silent upgrades retain the existing choices.
    ReadRegDWORD $DesktopLink HKCU "${ENTRY}" "DesktopShortcut"
    ReadRegDWORD $OpenWith HKCU "${ENTRY}" "OpenWith"
    ReadRegDWORD $Updates HKCU "${ENTRY}" "AutoUpdates"
FunctionEnd

Function Options
    !insertmacro MUI_HEADER_TEXT "${APP} ${VERSION}" "Install for your Windows account. Close Studio before continuing."
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
        Abort
    ${EndIf}
    ${NSD_CreateIcon} 0 0 24u 24u ""
    Pop $0
    ${NSD_SetIconFromInstaller} $0 $IconHandle
    ${NSD_CreateLabel} 32u 0 87% 28u "Setup adds Studio to your Start menu.$\r$\n$INSTDIR"
    Pop $0
    ${NSD_CreateCheckbox} 0 32u 100% 12u "Create a &desktop shortcut"
    Pop $DesktopBox
    ${NSD_SetState} $DesktopBox $DesktopLink
    ${NSD_CreateCheckbox} 0 48u 100% 12u "Add Studio to &Open with for .lum show files"
    Pop $OpenBox
    ${NSD_SetState} $OpenBox $OpenWith
    ${NSD_CreateCheckbox} 0 64u 100% 12u "Check &GitHub for updates once a day"
    Pop $UpdateBox
    ${NSD_SetState} $UpdateBox $Updates
    ${NSD_CreateLabel} 0 83u 100% 42u "Studio saves projects and recovery copies on your PC. Update checks share your IP address with GitHub. Optional AI tools can share show details with a provider you choose. You can change these settings in Studio."
    Pop $0
    ${NSD_CreateLink} 0 126u 100% 13u "Read the PicoLume Studio privacy policy"
    Pop $0
    ${NSD_OnClick} $0 Privacy
    nsDialogs::Show
    ${NSD_FreeIcon} $IconHandle
FunctionEnd

Function Privacy
    Pop $0
    ExecShell "open" "https://picolume.com/studio/privacy/"
FunctionEnd

Function OptionsLeave
    ${NSD_GetState} $DesktopBox $DesktopLink
    ${NSD_GetState} $OpenBox $OpenWith
    ${NSD_GetState} $UpdateBox $Updates
FunctionEnd

Function CheckRuntime
    ReadRegStr $0 HKLM "SOFTWARE\WOW6432Node\${EDGE}" "pv"
    ${If} $0 == ""
    ${OrIf} $0 == "0.0.0.0"
        ReadRegStr $0 HKCU "Software\${EDGE}" "pv"
    ${EndIf}
    ${If} $0 == ""
    ${OrIf} $0 == "0.0.0.0"
        StrCpy $0 ""
    ${EndIf}
FunctionEnd

; Keep install and removal in sync. Never remove a directory recursively.
!macro Payload ACTION
    ${ACTION} "${EXE}"
    ${ACTION} "manual.html"
    ${ACTION} "player.html"
    ${ACTION} "Verify-Studio.ps1"
    ${ACTION} "README.md"
    ${ACTION} "BETA.md"
    ${ACTION} "LICENSE.txt"
    ${ACTION} "THIRD-PARTY.txt"
!macroend
!macro AddFile NAME
    File "${PAYLOAD}\${NAME}"
!macroend
!macro RemoveFile NAME
    Delete "$INSTDIR\${NAME}"
!macroend

!macro ClearAssociation
    DeleteRegValue HKCU "${OPENWITH}" "${PROGID}"
    DeleteRegKey /ifempty HKCU "${OPENWITH}"
    DeleteRegKey /ifempty HKCU "Software\Classes\.lum"
    DeleteRegKey HKCU "${CLASS}"
!macroend

!macro CheckClosed
    ${If} ${FileExists} "$INSTDIR\${EXE}"
        ClearErrors
        FileOpen $0 "$INSTDIR\${EXE}" a
        ${If} ${Errors}
            MessageBox MB_ICONSTOP "Close all Studio windows and try again. No files were changed." /SD IDOK
            Abort
        ${EndIf}
        FileClose $0
    ${EndIf}
!macroend

Section
    !insertmacro CheckClosed
    Call CheckRuntime
    ${If} $0 == ""
        MessageBox MB_YESNO|MB_ICONQUESTION "Studio requires Microsoft Edge WebView2. Download and install it from Microsoft now?" /SD IDNO IDYES installRuntime
        SetErrorLevel 2
        Abort
        installRuntime:
        InitPluginsDir
        File "/oname=$PLUGINSDIR\WebView2Setup.exe" "${BOOTSTRAPPER}"
        ExecWait '"$PLUGINSDIR\WebView2Setup.exe" /silent /install' $1
        Call CheckRuntime
        ${If} $0 == ""
            MessageBox MB_ICONSTOP "WebView2 is unavailable. Install the Microsoft Edge WebView2 Runtime and run setup again." /SD IDOK
            Abort
        ${EndIf}
    ${EndIf}

    SetOutPath "$INSTDIR"
    !insertmacro Payload "!insertmacro AddFile"
    ClearErrors
    WriteUninstaller "$INSTDIR\Uninstall.exe"
    CreateShortcut "$SMPROGRAMS\${APP}.lnk" "$INSTDIR\${EXE}"
    ${If} $DesktopLink == 1
        CreateShortcut "$DESKTOP\${APP}.lnk" "$INSTDIR\${EXE}"
    ${EndIf}
    WriteRegStr HKCU "${ENTRY}" "DisplayName" "${APP}"
    WriteRegStr HKCU "${ENTRY}" "DisplayVersion" "${VERSION}"
    WriteRegStr HKCU "${ENTRY}" "Publisher" "PicoLume Project"
    WriteRegStr HKCU "${ENTRY}" "DisplayIcon" "$INSTDIR\${EXE}"
    WriteRegStr HKCU "${ENTRY}" "InstallLocation" "$INSTDIR"
    WriteRegStr HKCU "${ENTRY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
    WriteRegStr HKCU "${ENTRY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
    WriteRegDWORD HKCU "${ENTRY}" "NoModify" 1
    WriteRegDWORD HKCU "${ENTRY}" "NoRepair" 1
    WriteRegDWORD HKCU "${ENTRY}" "AutoUpdates" $Updates
    ${If} $OpenWith == 1
        WriteRegStr HKCU "${CLASS}" "" "PicoLume Studio show"
        WriteRegStr HKCU "${CLASS}\DefaultIcon" "" '"$INSTDIR\${EXE}",0'
        WriteRegStr HKCU "${CLASS}\shell\open\command" "" '"$INSTDIR\${EXE}" "%1"'
        WriteRegStr HKCU "${OPENWITH}" "${PROGID}" ""
    ${EndIf}
    ${If} ${Errors}
        MessageBox MB_ICONSTOP "Windows could not finish setting up Studio. Check permissions and run setup again." /SD IDOK
        Abort
    ${EndIf}
    ReadRegDWORD $0 HKCU "${ENTRY}" "DesktopShortcut"
    ${If} $0 == 1
    ${AndIf} $DesktopLink != 1
        Delete "$DESKTOP\${APP}.lnk"
    ${EndIf}
    ReadRegDWORD $0 HKCU "${ENTRY}" "OpenWith"
    ${If} $0 == 1
    ${AndIf} $OpenWith != 1
        !insertmacro ClearAssociation
    ${EndIf}
    WriteRegDWORD HKCU "${ENTRY}" "DesktopShortcut" $DesktopLink
    WriteRegDWORD HKCU "${ENTRY}" "OpenWith" $OpenWith
    System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd

Section "Uninstall"
    SetRegView 64
    SetShellVarContext current
    ReadRegStr $0 HKCU "${ENTRY}" "InstallLocation"
    ${If} $0 != "${ROOT}"
    ${OrIf} $INSTDIR != "${ROOT}"
        MessageBox MB_ICONSTOP "Run the installed copy of Uninstall.exe from your own Windows account." /SD IDOK
        Abort
    ${EndIf}
    !insertmacro CheckClosed
    ClearErrors
    !insertmacro Payload "!insertmacro RemoveFile"
    ${If} ${Errors}
        MessageBox MB_ICONSTOP "Close any open Studio files and run the uninstaller again." /SD IDOK
        Abort
    ${EndIf}
    Delete "$SMPROGRAMS\${APP}.lnk"
    ReadRegDWORD $0 HKCU "${ENTRY}" "DesktopShortcut"
    ${If} $0 == 1
        Delete "$DESKTOP\${APP}.lnk"
    ${EndIf}
    ReadRegDWORD $0 HKCU "${ENTRY}" "OpenWith"
    ${If} $0 == 1
        !insertmacro ClearAssociation
    ${EndIf}
    DeleteRegKey HKCU "${ENTRY}"
    System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
    Delete "$INSTDIR\Uninstall.exe"
    RMDir "$INSTDIR"
SectionEnd
