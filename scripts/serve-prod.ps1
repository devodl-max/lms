# Rebuild and (re)start the production server on port 3100, detached, then wait for /api/health.
# Usage: powershell -File scripts/serve-prod.ps1 [-NoBuild]
param([switch]$NoBuild)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$web = Join-Path $root "apps\web"

$conn = Get-NetTCPConnection -LocalPort 3100 -State Listen -ErrorAction SilentlyContinue
if ($conn) { $conn | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }; Start-Sleep -Seconds 2 }

if (-not $NoBuild) {
  Push-Location $web
  $env:NEXT_TELEMETRY_DISABLED = "1"
  & pnpm exec next build *> (Join-Path $env:TEMP "ssu-build.log")
  $code = $LASTEXITCODE
  Pop-Location
  if ($code -ne 0) { Get-Content (Join-Path $env:TEMP "ssu-build.log") -Tail 40; throw "build failed ($code)" }
  Write-Output "build ok"
}

$log = Join-Path $env:TEMP "ssu-prod.log"
Start-Process -FilePath "cmd.exe" -ArgumentList "/c", "pnpm exec next start -p 3100 > `"$log`" 2>&1" -WorkingDirectory $web -WindowStyle Hidden | Out-Null
for ($i = 0; $i -lt 60; $i++) {
  try { $r = Invoke-WebRequest -UseBasicParsing -Uri "http://localhost:3100/api/health" -TimeoutSec 5; if ($r.StatusCode -eq 200) { Write-Output "server up"; exit 0 } } catch { }
  Start-Sleep -Seconds 2
}
throw "server did not become healthy; see $log"
