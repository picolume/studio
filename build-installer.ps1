# Wrap the portable payload, without compiling Studio a second time.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$bin = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'build/bin')).Path
$version = (Get-Content -LiteralPath "$PSScriptRoot/frontend/package.json" -Raw | ConvertFrom-Json).version
if ($version -notmatch '^(\d+\.\d+\.\d+)(?:-[a-z]+\.(\d+))?$') { throw 'Unsupported Studio version' }
$fileVersion = "$($Matches[1]).$([int]$Matches[2])"
$name = "PicoLumeStudio-$version-windows-x64"
$zip = Join-Path $bin "$name.zip"
$setup = Join-Path $bin "$name-setup.exe"
if ((Get-FileHash -LiteralPath $zip).Hash -ne (Get-Content -LiteralPath "$zip.sha256" -Raw).Split(' ')[0]) {
    throw 'Portable ZIP checksum mismatch'
}

# Prefer the pinned compiler from get-nsis.ps1 over a system-wide installation.
$compiler = Join-Path $bin 'installer-tools/nsis-3.13/bin/makensis.exe'
if (!(Test-Path -LiteralPath $compiler)) {
    $compiler = (Get-Command makensis.exe -ErrorAction SilentlyContinue).Source
    if (!$compiler) { $compiler = "${env:ProgramFiles(x86)}\NSIS\makensis.exe" }
}
if (!(Test-Path -LiteralPath $compiler)) { throw 'Install NSIS 3 or run ./get-nsis.ps1 first.' }

# Wails already pins this Microsoft bootstrapper in the Go module cache.
Push-Location $PSScriptRoot
try {
    $wails = go list -m -f '{{.Dir}}' github.com/wailsapp/wails/v2
    if ($LASTEXITCODE -ne 0 -or !$wails) { throw 'Build Studio before packaging the installer.' }
    $bootstrapper = Join-Path $wails 'internal/webview2runtime/MicrosoftEdgeWebview2Setup.exe'
    $signature = Get-AuthenticodeSignature -FilePath $bootstrapper
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch '(^|, )CN=Microsoft Corporation(,|$)') {
        throw 'Could not verify the Microsoft WebView2 bootstrapper.'
    }
    $payload = Join-Path $bin ('payload-' + [guid]::NewGuid().ToString('N'))
    Expand-Archive -LiteralPath $zip -DestinationPath $payload
    if ((Get-FileHash "$payload/PicoLumeStudio.exe").Hash -ne (Get-FileHash "$bin/PicoLumeStudio.exe").Hash) {
        throw 'The ZIP and Studio executable differ. Rebuild with ./build-windows.ps1 -Installer.'
    }
    & $compiler /WX /V2 "/DVERSION=$version" "/DFILEVERSION=$fileVersion" "/DPAYLOAD=$payload" "/DOUTPUT=$setup" "/DBOOTSTRAPPER=$bootstrapper" 'build/windows/installer/studio.nsi'
    if ($LASTEXITCODE -ne 0) { throw 'NSIS could not build the installer.' }
    $hash = (Get-FileHash -LiteralPath $setup).Hash.ToLowerInvariant()
    Set-Content -LiteralPath "$setup.sha256" -Encoding ascii -Value "$hash  $name-setup.exe"
    Write-Output "Packaged $setup ($hash)"
} finally {
    Pop-Location
    if ($payload -and (Test-Path -LiteralPath $payload)) {
        $dir = Get-Item -LiteralPath $payload
        if ($dir.Parent.FullName -eq $bin -and $dir.Name -match '^payload-[a-f0-9]{32}$' -and !$dir.LinkType) {
            Remove-Item -LiteralPath $dir.FullName -Recurse -Force
        }
    }
}
