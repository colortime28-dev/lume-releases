# Downloads the VPN engines from their official GitHub releases into vendor\vpn:
#   sing-box v1.14.13   (SagerNet/sing-box)  -> vendor\vpn\sing-box.exe + LICENSE
#   Xray-core v26.12.31 (XTLS/Xray-core)     -> vendor\vpn\xray.exe + LICENSE.xray
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File fetch-vpn-engines.ps1
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$vpn = Join-Path $root 'vendor\vpn'
New-Item -ItemType Directory -Force -Path $vpn | Out-Null
$tmp = Join-Path $env:TEMP ('lume-vpn-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
try {
  Write-Host 'Downloading sing-box v1.14.13...'
  $sbZip = Join-Path $tmp 'sing-box.zip'
  Invoke-WebRequest -Uri 'https://github.com/SagerNet/sing-box/releases/download/v1.14.13/sing-box-1.14.13-windows-amd64.zip' -OutFile $sbZip -UseBasicParsing
  Expand-Archive -Path $sbZip -DestinationPath (Join-Path $tmp 'sb') -Force
  $sbExe = Get-ChildItem (Join-Path $tmp 'sb') -Recurse -Filter 'sing-box.exe' | Select-Object -First 1
  if (-not $sbExe) { throw 'sing-box.exe not found in the archive' }
  Copy-Item -LiteralPath $sbExe.FullName -Destination (Join-Path $vpn 'sing-box.exe') -Force
  $sbLic = Get-ChildItem (Join-Path $tmp 'sb') -Recurse -Filter 'LICENSE*' | Select-Object -First 1
  if ($sbLic) { Copy-Item -LiteralPath $sbLic.FullName -Destination (Join-Path $vpn 'LICENSE') -Force }

  Write-Host 'Downloading Xray-core v26.12.31...'
  $xrZip = Join-Path $tmp 'xray.zip'
  Invoke-WebRequest -Uri 'https://github.com/XTLS/Xray-core/releases/download/v26.12.31/Xray-windows-64.zip' -OutFile $xrZip -UseBasicParsing
  Expand-Archive -Path $xrZip -DestinationPath (Join-Path $tmp 'xr') -Force
  $xrExe = Get-ChildItem (Join-Path $tmp 'xr') -Recurse -Filter 'xray.exe' | Select-Object -First 1
  if (-not $xrExe) { throw 'xray.exe not found in the archive' }
  Copy-Item -LiteralPath $xrExe.FullName -Destination (Join-Path $vpn 'xray.exe') -Force
  $xrLic = Get-ChildItem (Join-Path $tmp 'xr') -Recurse -Filter 'LICENSE*' | Select-Object -First 1
  if ($xrLic) { Copy-Item -LiteralPath $xrLic.FullName -Destination (Join-Path $vpn 'LICENSE.xray') -Force }

  Write-Host ('sing-box.exe: ' + (Get-Item (Join-Path $vpn 'sing-box.exe')).Length + ' bytes')
  Write-Host ('xray.exe:     ' + (Get-Item (Join-Path $vpn 'xray.exe')).Length + ' bytes')
  Write-Host ('Done: ' + $vpn)
} finally {
  # Cleanup is best-effort: on some systems %TEMP% uses an 8.3 short path and Remove-Item may fail.
  try { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction Stop } catch { }
}
