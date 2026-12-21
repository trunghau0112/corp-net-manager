@echo off
title LAN-HR HTTPS Tunnel (Cloudflare)
echo Dang kiem tra cloudflared...
where cloudflared >nul 2>nul
if %errorlevel% neq 0 (
    echo Chua co cloudflared. Dang tai tu dong bang winget...
    winget install --id Cloudflare.cloudflared -e --accept-package-agreements --accept-source-agreements
)
echo.
echo Dang mo duong truyen HTTPS cho Web App (Cong 3000)...
echo Hay copy link https://....trycloudflare.com ben duoi de mo tren iPhone/Android (khong can Expo Go, mo duoc Camera Live!).
echo.
cloudflared tunnel --url http://localhost:3000
pause
