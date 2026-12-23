# Fetch a pinned compiler for the build directory only. No system installation.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$tools = Join-Path $PSScriptRoot 'build/bin/installer-tools'
New-Item -ItemType Directory -Force -Path $tools | Out-Null
$zip = Join-Path $tools 'nsis-3.13.zip'
$hash = 'BA63DFFC4410EE89193E1CB5A41989991BD77C61068DA17E3156D136B7B0B3D8'
if (!(Test-Path -LiteralPath $zip) -or (Get-FileHash -LiteralPath $zip).Hash -ne $hash) {
    Invoke-WebRequest -UseBasicParsing -Uri 'https://downloads.sourceforge.net/project/nsis/NSIS%203/3.13/nsis-3.13.zip' -OutFile $zip
}
if ((Get-FileHash -LiteralPath $zip).Hash -ne $hash) { throw 'Unexpected NSIS archive checksum.' }
Expand-Archive -LiteralPath $zip -DestinationPath $tools -Force
