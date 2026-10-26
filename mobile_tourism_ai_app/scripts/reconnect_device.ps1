# Re-establishes the adb reverse port forward the Flutter app relies on to reach the
# backend at http://localhost:5000 over USB. Run this once each time the phone is
# reconnected, rebooted, or the PC wakes from sleep -- the forward does not persist
# (see lib/core/network/api_config.dart for why localhost is used instead of a LAN IP).

$ErrorActionPreference = 'Stop'

Write-Host "Checking for a connected device..." -ForegroundColor Cyan
$devices = adb devices | Select-String -Pattern "\tdevice$"
if (-not $devices) {
    Write-Host "No device found. Plug in the phone (USB debugging enabled) and try again." -ForegroundColor Red
    exit 1
}

Write-Host "Restoring port forward: phone:5000 -> PC:5000 ..." -ForegroundColor Cyan
adb reverse tcp:5000 tcp:5000
if ($LASTEXITCODE -ne 0) {
    Write-Host "adb reverse failed. Is the device authorized for USB debugging?" -ForegroundColor Red
    exit 1
}

Write-Host "Verifying the phone can reach the backend..." -ForegroundColor Cyan
$curlCmd = 'curl -s -o /dev/null -w PCT%{http_code}PCT http://localhost:5000/api/v1/health'
$shellOutput = adb shell $curlCmd 2>$null
$status = ($shellOutput | Select-String -Pattern 'PCT(\d+)PCT').Matches.Groups[1].Value

if ($status -eq '200') {
    Write-Host "Connected - the backend is reachable from the phone (HTTP 200)." -ForegroundColor Green
} else {
    Write-Host "Port forward is set, but the health check did not return 200 (got: '$status')." -ForegroundColor Yellow
    Write-Host "Make sure the biliroute-api server is actually running (npm run dev) on this PC." -ForegroundColor Yellow
}
