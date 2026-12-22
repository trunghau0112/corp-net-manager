@echo off
title LAN-HR Enterprise - 1-Click Update Server
cd /d "%~dp0"

echo ======================================================
echo  DANG CAP NHAT HE THONG LAN-HR LEN BAN MOI NHAT...
echo ======================================================

echo [1/4] Dung cac tien trinh Server cu...
taskkill /FI "WINDOWTITLE eq LAN-HR Backend*" /T /F >nul 2>nul
taskkill /FI "WINDOWTITLE eq LAN-HR Web Admin*" /T /F >nul 2>nul
taskkill /FI "WINDOWTITLE eq LAN-HR Tunnel*" /T /F >nul 2>nul
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 4000,3000 -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }" >nul 2>nul

echo [2/4] Keo code moi nhat tu GitHub...
git pull origin main

echo [3/4] Dong bo thu vien va Database...
call npm install
cd /d "%~dp0backend"
call npx prisma db push --skip-generate
call npx prisma generate
cd /d "%~dp0"

echo [4/5] Dong goi san bo cai Desktop cho nhan vien...
call "%~dp0TAO_BO_CAI_NHAN_VIEN.bat" --nopause

echo [5/5] Khoi dong lai Server...
call "%~dp0START_ALL_SERVER.bat"
