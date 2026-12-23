# Prepare the bundled Raspberry Pi Pico receiver image without touching any device.
$ErrorActionPreference = 'Stop'
$sketch = (Resolve-Path "$PSScriptRoot/../firmware/picolume_receiver").Path
$out = Join-Path $PSScriptRoot 'build/bin/receiver'
New-Item -ItemType Directory -Force -Path $out | Out-Null
arduino-cli compile --fqbn rp2040:rp2040:rpipico:flash=2097152_1048576 --output-dir $out $sketch
if ($LASTEXITCODE -ne 0) { throw "Receiver build failed" }
Copy-Item -LiteralPath "$out/picolume_receiver.ino.uf2" -Destination "$PSScriptRoot/receiver/PicoLume-0.4.0.uf2" -Force
Get-FileHash -LiteralPath "$PSScriptRoot/receiver/PicoLume-0.4.0.uf2"
