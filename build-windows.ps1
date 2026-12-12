# Run from PowerShell with Go, npm and Wails v2 available on PATH.
[CmdletBinding()]
param([switch]$Install)
$ErrorActionPreference = 'Stop'
$previousToolchain = $env:GOTOOLCHAIN
function Invoke-StudioBuildStep {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program $Arguments failed ($LASTEXITCODE)" }
}
Push-Location $PSScriptRoot
try {
    $env:GOTOOLCHAIN = 'go1.25.13'
    Set-Location -LiteralPath (Join-Path $PSScriptRoot 'frontend')
    if ($Install -or !(Test-Path -LiteralPath 'node_modules')) {
        Invoke-StudioBuildStep npm @('ci','--no-audit','--no-fund')
    }
    Invoke-StudioBuildStep npm @('run','test:run')
    Invoke-StudioBuildStep npm @('run','build')
    Set-Location -LiteralPath $PSScriptRoot
    Invoke-StudioBuildStep go @('test','./...')
    # The typed adapter calls the Wails runtime directly. Vite has already populated dist.
    Invoke-StudioBuildStep wails @('build','-m','-s','-skipbindings','-skipembedcreate')
} finally {
    $env:GOTOOLCHAIN = $previousToolchain
    Pop-Location
}
