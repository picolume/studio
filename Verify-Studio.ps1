# Run from the extracted portable build. Uses temporary data and skips receiver discovery.
[CmdletBinding()]
param([string]$ExpectedVersion)
$ErrorActionPreference = 'Stop'
Write-Output "$([Environment]::OSVersion.VersionString), 64-bit OS $([Environment]::Is64BitOperatingSystem)"
$exe = Join-Path $PSScriptRoot 'PicoLumeStudio.exe'
$probe = Start-Process -FilePath $exe -ArgumentList '--self-test' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru
if (!$probe.WaitForExit(75000)) {
    if ($probe.Path -eq $exe) {Stop-Process -InputObject $probe}
    throw 'Studio package check timed out'
}
$result = Join-Path $PSScriptRoot "studio-check-$($probe.Id).txt"
if (!(Test-Path -LiteralPath $result)) { throw "Studio did not start. Check WebView2 and extract the package into a writable folder." }
$report = Get-Content -LiteralPath $result -Raw
if ($probe.ExitCode -ne 0 -or $report.Trim() -notmatch '^PASS ([0-9a-z.-]+)$') {throw "Package check failed. $report"}
if ($ExpectedVersion -and $Matches[1] -ne $ExpectedVersion) {throw 'Studio version mismatch'}
Write-Output "Verified $($Matches[1]) in WebView2. Editor, player, audio, lighting export, rehearsal ZIP export and reopen, project history and recovery passed."
Remove-Item -LiteralPath $result
Write-Output "Executable SHA-256 $((Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash)"
