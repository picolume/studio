# This test changes the runner's per-user installation. Never run on a developer's PC.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:STUDIO_RUNNER -ne 'github-hosted') {
    throw 'Installer lifecycle tests require a disposable GitHub-hosted Windows runner.'
}
$version = (Get-Content -LiteralPath "$PSScriptRoot/frontend/package.json" -Raw | ConvertFrom-Json).version
$setup = "$PSScriptRoot\build\bin\PicoLumeStudio-$version-windows-x64-setup.exe"
if ((Get-FileHash -LiteralPath $setup).Hash -ne (Get-Content -LiteralPath "$setup.sha256" -Raw).Split(' ')[0]) {
    throw 'Installer checksum mismatch'
}
$folder = Join-Path $env:LOCALAPPDATA 'Programs\PicoLume Studio'
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\PicoLumeStudio'
$prog = 'HKCU:\Software\Classes\PicoLumeStudio.Show'
$start = Join-Path ([Environment]::GetFolderPath('Programs')) 'PicoLume Studio.lnk'
$desktop = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'PicoLume Studio.lnk'
foreach ($item in @($folder, $key, $prog, $start, $desktop)) {
    if (Test-Path -LiteralPath $item) { throw "Expected a clean runner, found $item" }
}

function Invoke-StudioSetup([string]$File) {
    $process = Start-Process -FilePath $File -ArgumentList '/S' -WindowStyle Hidden -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "$File exited with $($process.ExitCode)" }
}

Invoke-StudioSetup $setup
$entry = Get-ItemProperty -LiteralPath $key
if ($entry.InstallLocation -ne $folder -or $entry.DisplayVersion -ne $version -or
    $entry.AutoUpdates -ne 0 -or !(Test-Path -LiteralPath $start) -or
    (Test-Path -LiteralPath $desktop) -or (Test-Path -LiteralPath $prog)) {
    throw 'Unexpected fresh install settings'
}
$exe = Join-Path $folder 'PicoLumeStudio.exe'
if ((Get-FileHash -LiteralPath $exe).Hash -ne (Get-FileHash -LiteralPath "$PSScriptRoot/build/bin/PicoLumeStudio.exe").Hash) {
    throw 'Installed Studio differs from the portable build'
}
& "$folder\Verify-Studio.ps1" -ExpectedVersion $version

# Simulate a previous release with all three options enabled and a user file.
$show = Join-Path $folder 'Keep me.lum'
Set-Content -LiteralPath $show -Value 'keep'
Set-Content -LiteralPath "$folder\README.md" -Value 'old'
Set-ItemProperty -LiteralPath $key -Name DisplayVersion -Value '0.0.1'
foreach ($option in 'AutoUpdates', 'OpenWith', 'DesktopShortcut') {
    Set-ItemProperty -LiteralPath $key -Name $option -Value 1
}
Invoke-StudioSetup $setup
$entry = Get-ItemProperty -LiteralPath $key
if ($entry.DisplayVersion -ne $version -or $entry.AutoUpdates -ne 1 -or
    !(Test-Path -LiteralPath $desktop) -or !(Test-Path -LiteralPath "$prog\shell\open\command") -or
    (Get-Content -LiteralPath $show) -ne 'keep' -or
    (Get-FileHash -LiteralPath "$folder\README.md").Hash -ne (Get-FileHash -LiteralPath "$PSScriptRoot/README.md").Hash) {
    throw 'Upgrade failed to refresh files or retain choices'
}
Invoke-StudioSetup "$folder\Uninstall.exe"
foreach ($item in @($exe, "$folder\Uninstall.exe", $key, $prog, $start, $desktop)) {
    if (Test-Path -LiteralPath $item) { throw "Uninstall left $item" }
}
if ((Get-Content -LiteralPath $show) -ne 'keep') { throw 'Uninstall changed a user file' }
Write-Output 'Verified per-user installation, upgrade, uninstallation and preservation of user files.'
