@echo off
title Tao Bo Cai Desktop Cho Nhan Vien (1-Click)
cd /d "%~dp0"

echo ======================================================
echo  DANG TAO FILE CAI DAT CHO MAY NHAN VIEN...
echo ======================================================

powershell -NoProfile -Command ^
  "$distSrc = Join-Path '%~dp0' 'node_modules\electron\dist'; " ^
  "if (-not (Test-Path $distSrc)) { Write-Host 'Chua thay thu vien electron! Hay chay UPDATE_SERVER.bat truoc.' -ForegroundColor Red; exit 1 }; " ^
  "$outDir = Join-Path '%~dp0' 'desktop-agent\dist-exe\LAN-HR Desktop Agent-win32-x64'; " ^
  "Remove-Item -Recurse -Force $outDir -ErrorAction SilentlyContinue; " ^
  "Copy-Item -Recurse -Force $distSrc $outDir; " ^
  "if (Test-Path \"$outDir\electron.exe\") { Rename-Item \"$outDir\electron.exe\" 'LAN-HR Desktop Agent.exe' -Force }; " ^
  "$asarSrc = Join-Path '%~dp0' 'desktop-agent\dist-exe\app.asar'; " ^
  "Copy-Item -Force $asarSrc \"$outDir\resources\app.asar\"; " ^
  "$zipOut = Join-Path '%~dp0' 'desktop-agent\dist-exe\LAN-HR-Desktop-Agent-win64.zip'; " ^
  "Compress-Archive -Path \"$outDir\*\" -DestinationPath $zipOut -Force; " ^
  "Write-Host 'XONG! Nhan vien chi can vao checkin.lambofx.net bam nut Tai App Desktop PC!' -ForegroundColor Green"

pause
