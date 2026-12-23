# Fetch a pinned compiler for the build directory only. No system installation.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$tools = Join-Path $PSScriptRoot 'build/bin/installer-tools'
New-Item -ItemType Directory -Force -Path $tools | Out-Null
$zip = Join-Path $tools 'nsis-3.13.zip'
$hash = 'BA63DFFC4410EE89193E1CB5A41989991BD77C61068DA17E3156D136B7B0B3D8'
if (!(Test-Path -LiteralPath $zip) -or (Get-FileHash -LiteralPath $zip).Hash -ne $hash) {
    # SourceForge sometimes returns an HTML landing page with HTTP 200.
    # Only promote a completed, verified download to the compiler cache.
    $part = "$zip.part"
    try {
        foreach ($mirror in 'downloads', 'pilotfiber.dl', 'netix.dl', 'deac-riga.dl') {
            $url = "https://$mirror.sourceforge.net/project/nsis/NSIS%203/3.13/nsis-3.13.zip"
            Write-Output "Downloading NSIS from $mirror.sourceforge.net"
            curl.exe --fail --silent --show-error --location --proto '=https' --max-time 45 --output $part $url
            if ($LASTEXITCODE -ne 0) { continue }
            if ((Get-FileHash -LiteralPath $part).Hash -eq $hash) {
                Move-Item -LiteralPath $part -Destination $zip -Force
                break
            }
            Write-Warning "Rejected $((Get-Item -LiteralPath $part).Length) bytes from $mirror due to a checksum mismatch."
        }
    } finally {
        if (Test-Path -LiteralPath $part) { Remove-Item -LiteralPath $part }
    }
}
if (!(Test-Path -LiteralPath $zip) -or (Get-FileHash -LiteralPath $zip).Hash -ne $hash) {
    throw 'Could not obtain a verified NSIS 3.13 archive.'
}
Expand-Archive -LiteralPath $zip -DestinationPath $tools -Force
