# Verify the ZIP independently of the build directory and the user's Studio profile.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$version = (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'frontend/package.json') -Raw | ConvertFrom-Json).version
$bin = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'build/bin')).Path
$zip = Join-Path $bin "PicoLumeStudio-$version-windows-x64.zip"
$hash = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash
if ((Get-Content -LiteralPath "$zip.sha256" -Raw).Split(' ')[0] -ne $hash) {throw 'Package checksum mismatch'}
$work = Join-Path $bin ('verify-' + [guid]::NewGuid().ToString('N'))
Expand-Archive -LiteralPath $zip -DestinationPath $work
foreach ($file in @('PicoLumeStudio.exe','manual.html','README.md','THIRD-PARTY.txt','LICENSE.txt','BETA.md')) {
    if (!(Get-Item -LiteralPath (Join-Path $work $file)).Length) {throw "Missing $file"}
}
$exe = Join-Path $work 'PicoLumeStudio.exe'
$probe = Start-Process -FilePath $exe -ArgumentList '--self-test' -WorkingDirectory $work -WindowStyle Hidden -PassThru
if (!$probe.WaitForExit(75000)) {
    if ($probe.Path -eq $exe) {Stop-Process -InputObject $probe}
    throw 'Studio package check timed out'
}
$report = Get-Content -LiteralPath (Join-Path $work "studio-check-$($probe.Id).txt") -Raw
if ($probe.ExitCode -ne 0 -or $report.Trim() -ne "PASS $version") {throw "Package check failed. $report"}
Write-Output "Verified $version in WebView2. Editor, audio, lighting export, rehearsal ZIP export and reopen, project history and recovery passed."
$resolved = (Resolve-Path -LiteralPath $work).Path
if ($resolved -eq $work -and (Split-Path -Parent $resolved) -eq $bin -and (Split-Path -Leaf $resolved) -match '^verify-[a-f0-9]{32}$' -and !(Get-Item -LiteralPath $resolved).LinkType) {
    Remove-Item -LiteralPath $resolved -Recurse -Force
}
