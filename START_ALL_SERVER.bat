@echo off
title LAN-HR Enterprise Server - 1-Click Launcher
setlocal
cd /d "%~dp0"

echo [1/3] Khoi dong Backend API (Port 4000)...
start "LAN-HR Backend" cmd /k "cd /d "%~dp0backend" && npm run start:dev"

echo [2/3] Khoi dong Web Admin & PWA (Port 3000)...
start "LAN-HR Web Admin" cmd /k "cd /d "%~dp0web-admin" && npm run dev"

echo [3/3] Kiem tra va khoi dong Cloudflare HTTPS Tunnel...
where cloudflared >nul 2>nul
if %errorlevel% neq 0 (
    echo Chua tim thay cloudflared trong PATH, dang cai dat tu dong...
    winget install --id Cloudflare.cloudflared -e --accept-package-agreements --accept-source-agreements
)

if exist "%USERPROFILE%\.cloudflared\config.yml" (
    cloudflared tunnel route dns 3c24cf01-2d7c-46d5-8850-60b0572cab27 checkin.lambofx.net >nul 2>nul
    start "LAN-HR Tunnel (checkin.lambofx.net)" cmd /k "cloudflared tunnel run 3c24cf01-2d7c-46d5-8850-60b0572cab27"
    echo.
    echo ======================================================
    echo  HE THONG DA SAN SANG!
    echo  - LAN Noi bo: http://localhost:3000
    echo  - HTTPS Mobile/4G: https://checkin.lambofx.net
    echo ======================================================
) else (
    start "LAN-HR Quick Tunnel" cmd /k "cloudflared tunnel --url http://localhost:3000"
    echo.
    echo ======================================================
    echo  HE THONG DA SAN SANG (Quick Tunnel)!
    echo  Xem link https://....trycloudflare.com trong cua so Tunnel.
    echo ======================================================
)
pause
