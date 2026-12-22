@echo off
title Tao Bo Cai Desktop Cho Nhan Vien
cd /d "%~dp0"

echo ======================================================
echo  DANG TAO FILE CAI DAT CHO MAY NHAN VIEN...
echo ======================================================

if not exist "node_modules\electron\dist\electron.exe" (
  if not exist "desktop-agent\node_modules\electron\dist\electron.exe" (
    echo [1/2] Dang cai dat thu vien va nhan Electron...
    call npm install
  )
)

if not exist "node_modules\electron\dist\electron.exe" (
  if exist "node_modules\electron\install.js" (
    node node_modules\electron\install.js
  )
)

echo [2/2] Dang dong goi LAN-HR-Desktop-Agent-win64.zip...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0desktop-agent\build-zip.ps1"

if %errorlevel% neq 0 (
  echo Co loi xay ra! Vui long kiem tra dong bao do o tren.
  if not "%1"=="--nopause" pause
  exit /b 1
)

if "%1"=="--nopause" exit /b 0
pause
