@echo off
title LAN-HR Enterprise Suite - Dev Launcher
echo Starting LAN-HR Backend (Port 4000)...
start "LAN-HR Backend" cmd /k "cd /d d:\web\lan-hr-system\backend && npm run start:dev"
echo Starting LAN-HR Web Admin & PWA (Port 3000)...
start "LAN-HR Web Admin" cmd /k "cd /d d:\web\lan-hr-system\web-admin && npm run dev"
echo.
echo Mo trinh duyet tai: http://localhost:3000
pause
