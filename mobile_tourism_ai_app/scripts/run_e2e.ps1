# Runs the on-device tests on a phone connected over USB: the map routes (integration_test/map_routes_test.dart,
# the default) or the fares (integration_test/fares_test.dart).
#
#   powershell -ExecutionPolicy Bypass -File scripts\run_e2e.ps1            first connected phone
#   powershell -ExecutionPolicy Bypass -File scripts\run_e2e.ps1 -Device 10AF5C2HX6004XU
#   powershell -ExecutionPolicy Bypass -File scripts\run_e2e.ps1 -Target fares
#
# The fares run signs in to the API here, on the PC, with the admin account in ..\biliroute-api\.env and hands the
# test only the token (--dart-define=E2E_ADMIN_TOKEN); the password never reaches the phone.
#
# Checks the phone and the API, sets adb reverse, grants location, runs the tests through flutter drive (so the
# screenshots reach the PC), captures a real screenshot whenever the test prints SHOT:<case>, then prints a table.
param(
  [string]$Device = '',
  # screens: screenshots of the main screens for the slides (integration_test/screens_test.dart)
  [ValidateSet('map_routes', 'fares', 'home', 'screens')] [string]$Target = 'map_routes',
  # fares only: sections to run, e.g. -Only mapcard,farerule (itinerary, mapcard, selection, farerule)
  [string]$Only = '',
  # Skip putting the normal app back on the phone after the run.
  [switch]$NoReinstall,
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

# 2. Tunnel to the API, and location permission (screen woken: a launch with the screen off can stall)
& adb -s $Device reverse tcp:5000 tcp:5000 | Out-Null
& adb -s $Device shell input keyevent KEYCODE_WAKEUP 2>&1 | Out-Null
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

# 3b. Admin token for the fares run (the test creates, checks and deletes a FareRule through the admin API)
$defines = @()
if ($Only) { $defines += "--dart-define=E2E_ONLY=$Only" }
if ($Target -eq 'fares') {
  $envFile = Join-Path $root '..\biliroute-api\.env'
  $vars = @{}
  if (Test-Path $envFile) {
    Get-Content $envFile | ForEach-Object {
      if ($_ -match '^\s*(ADMIN_EMAIL|ADMIN_PASSWORD)\s*=\s*(.*)$') { $vars[$Matches[1]] = $Matches[2].Trim().Trim('"') }
    }
  }
  if ($vars.ADMIN_EMAIL -and $vars.ADMIN_PASSWORD) {
    try {
      $body = @{ email = $vars.ADMIN_EMAIL; password = $vars.ADMIN_PASSWORD } | ConvertTo-Json
      $login = Invoke-RestMethod -Method Post -TimeoutSec 10 -ContentType 'application/json' `
        -Uri ($ApiHealth -replace '/health$', '/auth/login') -Body $body
      $token = if ($login.data.token) { $login.data.token } else { $login.token }
      if ($token) { $defines += "--dart-define=E2E_ADMIN_TOKEN=$token"; Write-Host 'Admin: signed in (only the token goes to the test)' }
      else { Write-Host 'Admin login returned no token - the dynamic fare case will be skipped.' -ForegroundColor Yellow }
    } catch {
      Write-Host "Admin login failed ($($_.Exception.Message)) - the dynamic fare case will be skipped." -ForegroundColor Yellow
    }
  } else {
    Write-Host 'ADMIN_EMAIL / ADMIN_PASSWORD are not in biliroute-api\.env - the dynamic fare case will be skipped.' -ForegroundColor Yellow
  }
}

# 4. Run, watching for SHOT:<case> and E2E|... lines
$results = New-Object System.Collections.Generic.List[string]
$log = Join-Path $shots "last-run-$Target.log"
Remove-Item $log -ErrorAction SilentlyContinue

# flutter drive runs in its own process, writing to a file this loop follows. On some launches the app opens on a
# black screen and Flutter never starts in it (no app output at all); after $StallMinutes without any app output
# following the install, the run is stopped, the app reset, and the run started again (up to 3 tries).
$StallMinutes = 4
$raw = Join-Path $shots "raw-$Target.txt"
$attempt = 0
do {
  $attempt++
  $results.Clear()
  Remove-Item $raw -ErrorAction SilentlyContinue
  $cmdLine = "/c flutter drive --driver=test_driver/integration_test.dart --target=integration_test/${Target}_test.dart -d $Device $($defines -join ' ') > `"$raw`" 2>&1"
  $proc = Start-Process -FilePath 'cmd.exe' -ArgumentList $cmdLine -WorkingDirectory $root -WindowStyle Hidden -PassThru
  $seen = 0; $installedAt = $null; $appSpoke = $false; $stalled = $false
  while ($true) {
    Start-Sleep -Milliseconds 500
    $exited = $proc.HasExited
    $lines = @()
    if (Test-Path $raw) { $lines = @(Get-Content $raw -ErrorAction SilentlyContinue) }
    # The last line may still be being written; take it only once the run is over.
    $upTo = if ($exited) { $lines.Count } else { [Math]::Max($seen, $lines.Count - 1) }
    for ($i = $seen; $i -lt $upTo; $i++) {
      $line = "$($lines[$i])"
      Add-Content -Path $log -Value $line
      Write-Host $line
      if ($line -match '^Installing build') { $installedAt = Get-Date }
      if ($line -match 'I/flutter') { $appSpoke = $true }
      if ($line -match 'SHOT:(\S+)') {
        $file = Join-Path $shots ($Matches[1] + '.png')
        # cmd keeps the PNG bytes intact (PowerShell redirection would re-encode them).
        cmd /c "adb -s $Device exec-out screencap -p > `"$file`""
      }
      # NET:off / NET:on: the test asks for the phone to lose / regain the API (the adb reverse tunnel).
      if ($line -match 'NET:off') { & adb -s $Device reverse --remove tcp:5000 2>&1 | Out-Null }
      if ($line -match 'NET:on') { & adb -s $Device reverse tcp:5000 tcp:5000 2>&1 | Out-Null }
      if ($line -match '(E2E\|.*)$') { $results.Add($Matches[1]) }
    }
    $seen = $upTo
    if ($exited) { break }
    if ($installedAt -and -not $appSpoke -and ((Get-Date) - $installedAt).TotalMinutes -ge $StallMinutes) {
      $stalled = $true
      & taskkill /T /F /PID $proc.Id 2>&1 | Out-Null
      break
    }
  }
  if ($stalled) {
    Write-Host "STALL: the app showed no output $StallMinutes min after install (try $attempt of 3) - resetting the app and running again." -ForegroundColor Yellow
    & adb -s $Device shell am force-stop $package 2>&1 | Out-Null
    & adb -s $Device forward --remove-all 2>&1 | Out-Null
    & adb -s $Device reverse tcp:5000 tcp:5000 | Out-Null
    & adb -s $Device shell input keyevent KEYCODE_WAKEUP 2>&1 | Out-Null
  }
} while ($stalled -and $attempt -lt 3)
$driveExit = if ($stalled) { 1 } else { $proc.ExitCode }
# The phone always gets the API back, even when a run stopped while it was cut off.
& adb -s $Device reverse tcp:5000 tcp:5000 2>&1 | Out-Null

# 4b. flutter drive uninstalls its test build at the end: put the normal app (lib/main.dart, debug) back on the phone.
if (-not $NoReinstall) {
  Write-Host 'Reinstalling the normal BiliRoute debug build on the phone...'
  & flutter build apk --debug 2>&1 | Select-Object -Last 2 | ForEach-Object { Write-Host "$_" }
  $apk = Join-Path $root 'build\app\outputs\flutter-apk\app-debug.apk'
  $installOut = & adb -s $Device install -r $apk 2>&1
  if ($LASTEXITCODE -eq 0) { Write-Host 'BiliRoute installed on the phone.' }
  else { Write-Host "Reinstall failed: $installOut" -ForegroundColor Yellow }
}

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
