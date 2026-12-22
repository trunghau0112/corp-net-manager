@echo off
title Tao Bo Cai Desktop Cho Nhan Vien (1-Click)
cd /d "%~dp0"

echo ======================================================
echo  DANG TAO FILE CAI DAT CHO MAY NHAN VIEN...
echo ======================================================

if not exist "node_modules\electron\dist\electron.exe" (
  if not exist "desktop-agent\node_modules\electron\dist\electron.exe" (
    echo [1/2] Dang cai dat thu vien va nhan Electron (lan dau mat ~1 phut)...
    call npm install
  )
)

if not exist "node_modules\electron\dist\electron.exe" (
  if exist "node_modules\electron\install.js" (
    node node_modules\electron\install.js
  )
)

echo [2/2] Dang dong goi LAN-HR-Desktop-Agent-win64.zip...
powershell -NoProfile -Command ^
  "$ErrorActionPreference = 'Stop'; " ^
  "$root = '%~dp0'.TrimEnd('\'); " ^
  "$distSrc = Join-Path $root 'node_modules\electron\dist'; " ^
  "if (-not (Test-Path (Join-Path $distSrc 'electron.exe'))) { $distSrc = Join-Path $root 'desktop-agent\node_modules\electron\dist' }; " ^
  "if (-not (Test-Path (Join-Path $distSrc 'electron.exe'))) { Write-Host 'LOI: Khong tim thay electron.exe! Vui long kiem tra ket noi mang va Node.js.' -ForegroundColor Red; exit 1 }; " ^
  "$outDir = Join-Path $root 'desktop-agent\dist-exe\LAN-HR Desktop Agent-win32-x64'; " ^
  "Remove-Item -Recurse -Force $outDir -ErrorAction SilentlyContinue; " ^
  "New-Item -ItemType Directory -Path $outDir -Force | Out-Null; " ^
  "Copy-Item -Path \"$distSrc\*\" -Destination $outDir -Recurse -Force; " ^
  "Get-ChildItem (Join-Path $outDir 'locales') -Filter '*.pak' -ErrorAction SilentlyContinue | Where-Object { $_.Name -notin @('en-US.pak', 'vi.pak') } | Remove-Item -Force; " ^
  "if (Test-Path (Join-Path $outDir 'electron.exe')) { Move-Item -Path (Join-Path $outDir 'electron.exe') -Destination (Join-Path $outDir 'LAN-HR Desktop Agent.exe') -Force }; " ^
  "New-Item -ItemType Directory -Path (Join-Path $outDir 'resources') -Force | Out-Null; " ^
  "$asarSrc = Join-Path $root 'desktop-agent\dist-exe\app.asar'; " ^
  "Copy-Item -Force $asarSrc (Join-Path $outDir 'resources\app.asar'); " ^
  "$zipOut = Join-Path $root 'desktop-agent\dist-exe\LAN-HR-Desktop-Agent-win64.zip'; " ^
  "Compress-Archive -Path \"$outDir\*\" -DestinationPath $zipOut -Force; " ^
  "$sizeMb = [math]::Round((Get-Item $zipOut).Length / 1MB, 1); " ^
  "Write-Host \"XONG! File cai dat ($sizeMb MB) da san sang tai nut Tai App Desktop PC!\" -ForegroundColor Green"

if %errorlevel% neq 0 (
  echo Co loi xay ra! Vui long kiem tra dong bao do o tren.
  pause
  exit /b 1
)

if "%1"=="--nopause" exit /b 0
pause
