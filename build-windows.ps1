# Run from PowerShell with Go, npm and Wails v2 available on PATH.
[CmdletBinding()]
param([switch]$Install, [switch]$Package, [switch]$Installer)
$Package = $Package -or $Installer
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
    if ($Package) { Invoke-StudioBuildStep npm @('run','samples') }
    Set-Location -LiteralPath $PSScriptRoot
    Invoke-StudioBuildStep go @('test','./...')
    Invoke-StudioBuildStep go @('vet','./...')
    # The typed adapter calls the Wails runtime directly. Vite has already populated dist.
    Invoke-StudioBuildStep wails @('build','-m','-s','-skipbindings','-skipembedcreate')
    if ($Package) {
        $version = (Get-Content -LiteralPath frontend/package.json -Raw | ConvertFrom-Json).version
        $name = "PicoLumeStudio-$version-windows-x64"
        $out = Join-Path $PSScriptRoot "build/bin/$name.zip"
        $contents = @('build/bin/PicoLumeStudio.exe','frontend/dist/manual.html','frontend/dist/player.html','Verify-Studio.ps1','LICENSE.txt','README.md','docs/BETA.md','THIRD-PARTY.txt')
        Compress-Archive -LiteralPath $contents -DestinationPath $out -Force
        $hash = (Get-FileHash -LiteralPath $out -Algorithm SHA256).Hash.ToLowerInvariant()
        Set-Content -LiteralPath "$out.sha256" -Encoding ascii -Value "$hash  $name.zip"
        Write-Output "Packaged $out ($hash)"
        if ($Installer) { & ./build-installer.ps1 }
    }
} finally {
    $env:GOTOOLCHAIN = $previousToolchain
    Pop-Location
}
