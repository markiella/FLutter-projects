@echo off
REM Double-click convenience wrapper for reconnect_device.ps1 - bypasses PowerShell's
REM default execution-policy restriction for this one script without changing system policy.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0reconnect_device.ps1"
pause
