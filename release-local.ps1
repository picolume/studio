# Build local release artifacts from a clean Studio commit. No network publishing.
[CmdletBinding()]
param([switch]$Install)
$ErrorActionPreference = 'Stop'

function Get-StudioRevision {
    $status = git status --porcelain --untracked-files=normal
    if ($LASTEXITCODE -ne 0 -or $status) { throw 'Commit Studio changes before preparing a source release.' }
    $commit = git rev-parse --verify HEAD
    if ($LASTEXITCODE -ne 0 -or !$commit) { throw 'Cannot identify the Studio revision.' }
    return $commit
}

Push-Location -LiteralPath $PSScriptRoot
try {
    $commit = Get-StudioRevision
    $version = (Get-Content -LiteralPath frontend/package.json -Raw | ConvertFrom-Json).version
    if ($version -notmatch '^\d+\.\d+\.\d+(-[a-z0-9.]+)?$') { throw 'Invalid Studio version' }
    $name = "PicoLumeStudio-$version"
    & ./build-windows.ps1 -Installer -Install:$Install
    & ./test-package.ps1
    if ((Get-StudioRevision) -ne $commit) { throw 'Studio changed during the build. Rebuild the release.' }

    $out = Join-Path $PSScriptRoot "build/bin/release/$version-$($commit.Substring(0,8))"
    New-Item -Path $out -ItemType Directory -Force | Out-Null
    $src = Join-Path $out "$name-source.zip"
    git archive --format=zip "--prefix=$name/" "--output=$src" $commit
    if ($LASTEXITCODE -ne 0) { throw 'Source archive failed.' }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = [IO.Compression.ZipFile]::OpenRead($src)
    try {
        foreach ($required in @('LICENSE.txt','go.mod','frontend/package-lock.json','frontend/src/main.tsx','build-windows.ps1','build-installer.ps1','build/windows/installer/studio.nsi','frontend/public/FieldLights.wav')) {
            if (!$archive.GetEntry("$name/$required").Length) { throw "Source ZIP missing $required" }
        }
    } finally { $archive.Dispose() }

    $files = @("build/bin/$name-windows-x64.zip", "build/bin/$name-windows-x64-setup.exe", 'docs/BETA.md', 'frontend/dist/manual.html', 'frontend/dist/player.html','LICENSE.txt','THIRD-PARTY.txt')
    foreach ($demo in @('Field Lights','18-prop light check')) {
        $files += @("build/bin/rehearsal/$demo - Rehearsal.zip","build/bin/rehearsal/$demo - Run sheet.html")
    }
    Copy-Item -LiteralPath $files -Destination $out
    $revision = Join-Path $out 'REVISION.txt'
    $webAssets = Get-ChildItem -Path frontend/dist/assets/index-* -File | Where-Object { $_.Extension -in '.js','.css' }
    $web = foreach ($asset in $webAssets) { "Studio asset $($asset.Name) $((Get-FileHash -LiteralPath $asset.FullName).Hash.ToLowerInvariant())" }
    Set-Content -LiteralPath $revision -Encoding ascii -Value (@("PicoLume Studio $version", "Git commit $commit", 'Windows x64, unsigned', 'See BETA.md for remaining field tests.') + $web)
    $artifacts = @($src, $revision) + @($files | ForEach-Object { Join-Path $out (Split-Path -Leaf $_) })
    $checksums = foreach ($path in $artifacts) {
        $hash = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()
        "$hash  $(Split-Path -Leaf $path)"
    }
    Set-Content -LiteralPath (Join-Path $out 'SHA256SUMS.txt') -Encoding ascii -Value $checksums
    Write-Output "Local Studio release prepared in $out"
} finally { Pop-Location }
