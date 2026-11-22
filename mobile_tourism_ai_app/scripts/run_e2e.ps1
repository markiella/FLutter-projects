# Runs the on-device map route tests (integration_test/map_routes_test.dart) on a phone connected over USB.
#
#   powershell -ExecutionPolicy Bypass -File scripts\run_e2e.ps1            first connected phone
#   powershell -ExecutionPolicy Bypass -File scripts\run_e2e.ps1 -Device 10AF5C2HX6004XU
#
# Checks the phone and the API, sets adb reverse, grants location, runs the tests through flutter drive (so the
# screenshots reach the PC), captures a real screenshot whenever the test prints SHOT:<case>, then prints a table.
param(
  [string]$Device = '',
  [string]$ApiHealth = 'http://127.0.0.1:5000/api/v1/health'
)

# Native tools (adb, flutter) write warnings to stderr; that must not stop the run. Failures are checked explicitly.
$ErrorActionPreference = 'Continue'
$package = 'com.example.mobile_tourism_ai_app'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$shots = Join-Path $root 'integration_test\screenshots'
New-Item -ItemType Directory -Force $shots | Out-Null

# 1. Phone
$devices = @(& adb devices | Select-Object -Skip 1 | Where-Object { $_ -match '\tdevice$' } | ForEach-Object { ($_ -split '\t')[0] })
if ($devices.Count -eq 0) { Write-Host 'No phone connected (adb devices shows none in "device" state).' -ForegroundColor Red; exit 2 }
if (-not $Device) { $Device = $devices[0] }
if ($devices -notcontains $Device) { Write-Host "Phone $Device is not connected. Connected: $($devices -join ', ')" -ForegroundColor Red; exit 2 }
Write-Host "Phone: $Device"

# A run that was stopped can leave the app half-started and stale port forwards behind; the next launch then hangs on
# a black screen. Start clean.
& adb -s $Device shell am force-stop $package 2>&1 | Out-Null
& adb -s $Device forward --remove-all 2>&1 | Out-Null

# 2. Tunnel to the API, and location permission
& adb -s $Device reverse tcp:5000 tcp:5000 | Out-Null
# Best effort: flutter drive uninstalls the app after a run, so it may not be installed yet. The tests use a fake
# location and do not need the permission; it is granted here when the app is present.
foreach ($perm in 'ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION') {
  $out = & adb -s $Device shell pm grant $package "android.permission.$perm" 2>&1
  if ($LASTEXITCODE -ne 0) { Write-Host "Location permission not granted ($out) - the app is not installed yet; flutter drive installs it." }
}

# 3. API
try {
  $health = Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 $ApiHealth
  if ($health.StatusCode -ne 200) { throw "status $($health.StatusCode)" }
  Write-Host 'API: reachable'
} catch {
  Write-Host "API not reachable at $ApiHealth ($_). Start it with: cd ..\biliroute-api; npm start" -ForegroundColor Red
  exit 3
}

# 4. Run, watching for SHOT:<case> and E2E|... lines
$results = New-Object System.Collections.Generic.List[string]
$log = Join-Path $shots 'last-run.log'
& flutter drive --driver=test_driver/integration_test.dart --target=integration_test/map_routes_test.dart -d $Device 2>&1 |
  ForEach-Object {
    $line = "$_"
    Add-Content -Path $log -Value $line
    Write-Host $line
    if ($line -match 'SHOT:(\S+)') {
      $file = Join-Path $shots ($Matches[1] + '.png')
      # cmd keeps the PNG bytes intact (PowerShell redirection would re-encode them).
      cmd /c "adb -s $Device exec-out screencap -p > `"$file`""
    }
    if ($line -match '(E2E\|.*)$') { $results.Add($Matches[1]) }
  }
$driveExit = $LASTEXITCODE

# 5. Table
Write-Host ''
Write-Host 'Case                         Mode      Result  Route chosen / detail'
Write-Host '---------------------------  --------  ------  ---------------------'
foreach ($r in $results) {
  $f = $r -split '\|'
  $color = switch ($f[3]) { 'PASS' { 'Green' } 'OSRM' { 'Yellow' } default { 'Red' } }
  Write-Host ('{0,-27}  {1,-8}  {2,-6}  {3}' -f $f[1], $f[2], $f[3], $f[5]) -ForegroundColor $color
  if ($f[3] -ne 'PASS') { Write-Host ('{0,47}{1}' -f '', $f[4]) -ForegroundColor $color }
}
Write-Host ''
Write-Host "Screenshots: $shots"
Write-Host "Full log:    $log"
if ($results.Count -eq 0) { Write-Host 'No results were printed - see the log.' -ForegroundColor Red; exit 1 }
exit $driveExit
