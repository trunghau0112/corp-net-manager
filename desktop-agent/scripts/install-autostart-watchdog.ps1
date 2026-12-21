# Chạy script này bằng PowerShell (Run as Administrator) 1 lần trên máy nhân viên
# Tác dụng: Tự khởi động LAN-HR Desktop Agent cùng Windows & tự bật lại nếu bị tắt (Watchdog mỗi 1 phút)

param(
    [string]$ExePath = "C:\LAN-HR-Agent\LAN-HR Desktop Agent.exe"
)

if (-not (Test-Path $ExePath)) {
    Write-Host "Khong tim thay file EXE tai: $ExePath" -ForegroundColor Red
    Write-Host "Vui long copy thu muc LAN-HR Desktop Agent vao C:\LAN-HR-Agent\ hoac truyen tham so -ExePath"
    exit 1
}

# 1. Tao Task tu mo khi dang nhap Windows
$Action = New-ScheduledTaskAction -Execute $ExePath
$TriggerLogon = New-ScheduledTaskTrigger -AtLogOn
$TriggerRepeat = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 1)

# Script kiem tra neu chua chay thi tu mo lai
$WatchdogCmd = "if (-not (Get-Process -Name 'LAN-HR Desktop Agent' -ErrorAction SilentlyContinue)) { Start-Process '$ExePath' }"
$WatchdogAction = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -Command `"$WatchdogCmd`""

Register-ScheduledTask -TaskName "LAN-HR-AutoStart" -Action $Action -Trigger $TriggerLogon -Force | Out-Null
Register-ScheduledTask -TaskName "LAN-HR-Watchdog" -Action $WatchdogAction -Trigger $TriggerRepeat -Force | Out-Null

Write-Host "Da cai dat thanh cong Auto-Start & Watchdog cho LAN-HR Desktop Agent!" -ForegroundColor Green
