@echo off
title LAN-HR Enterprise Server - 1-Click Launcher
setlocal enabledelayedexpansion
cd /d "%~dp0"

echo [1/3] Khoi dong Backend API (Port 4000)...
start "LAN-HR Backend" cmd /k "cd /d "%~dp0backend" && npm run start:dev"

echo [2/3] Khoi dong Web Admin & PWA (Port 3000)...
start "LAN-HR Web Admin" cmd /k "cd /d "%~dp0web-admin" && npm run dev"

echo [3/3] Tim va khoi dong Cloudflare HTTPS Tunnel...
set "CF_EXE=cloudflared"
where cloudflared >nul 2>nul
if %errorlevel% neq 0 (
    if exist "C:\Program Files (x86)\cloudflared\cloudflared.exe" set "CF_EXE=C:\Program Files (x86)\cloudflared\cloudflared.exe"
    if exist "C:\Program Files\cloudflared\cloudflared.exe" set "CF_EXE=C:\Program Files\cloudflared\cloudflared.exe"
    if exist "%LOCALAPPDATA%\Microsoft\WinGet\Links\cloudflared.exe" set "CF_EXE=%LOCALAPPDATA%\Microsoft\WinGet\Links\cloudflared.exe"
)

if exist "%~dp0tunnel.token" (
    set /p TUNNEL_TOKEN=<"%~dp0tunnel.token"
    start "LAN-HR Tunnel (checkin.lambofx.net)" cmd /k ""%CF_EXE%" tunnel run --token !TUNNEL_TOKEN!"
    echo.
    echo ======================================================
    echo  HE THONG DA SAN SANG!
    echo  - LAN Noi bo: http://localhost:3000
    echo  - HTTPS Mobile/4G: https://checkin.lambofx.net
    echo ======================================================
) else (
    start "LAN-HR Quick Tunnel" cmd /k ""%CF_EXE%" tunnel --url http://localhost:3000"
    echo.
    echo ======================================================
    echo  HE THONG DA SAN SANG (Quick Tunnel)!
    echo ======================================================
)
pause
