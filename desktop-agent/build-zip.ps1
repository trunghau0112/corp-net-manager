$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $scriptDir

# Stop any running Desktop Agent holding locks in dist-exe
Get-Process -Name "LAN-HR Desktop Agent" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 300

$distSrc = Join-Path $root 'node_modules\electron\dist'
if (-not (Test-Path (Join-Path $distSrc 'electron.exe'))) {
  $distSrc = Join-Path $root 'desktop-agent\node_modules\electron\dist'
}
if (-not (Test-Path (Join-Path $distSrc 'electron.exe'))) {
  Write-Host 'LOI: Khong tim thay electron.exe! Hay chay npm install truoc.' -ForegroundColor Red
  exit 1
}

$outDir = Join-Path $root 'desktop-agent\dist-exe\LAN-HR Desktop Agent-win32-x64'
Remove-Item -Recurse -Force $outDir -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Path $outDir -Force | Out-Null

Copy-Item -Path "$distSrc\*" -Destination $outDir -Recurse -Force
Get-ChildItem (Join-Path $outDir 'locales') -Filter '*.pak' -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -notin @('en-US.pak', 'vi.pak') } |
  Remove-Item -Force -ErrorAction SilentlyContinue

$electronExe = Join-Path $outDir 'electron.exe'
$targetExe = Join-Path $outDir 'LAN-HR Desktop Agent.exe'
if (Test-Path $electronExe) {
  Move-Item -Path $electronExe -Destination $targetExe -Force
}

$resDir = Join-Path $outDir 'resources'
New-Item -ItemType Directory -Path $resDir -Force | Out-Null

$asarSrc = Join-Path $root 'desktop-agent\dist-exe\app.asar'
if (-not (Test-Path $asarSrc)) {
  Write-Host 'LOI: Khong tim thay desktop-agent\dist-exe\app.asar!' -ForegroundColor Red
  exit 1
}
Copy-Item -Force $asarSrc (Join-Path $resDir 'app.asar')

$zipOut = Join-Path $root 'desktop-agent\dist-exe\LAN-HR-Desktop-Agent-win64.zip'
Remove-Item -Force $zipOut -ErrorAction SilentlyContinue
Compress-Archive -Path "$outDir\*" -DestinationPath $zipOut -Force

$sizeMb = [math]::Round((Get-Item $zipOut).Length / 1MB, 1)
Write-Host "XONG! File cai dat ($sizeMb MB) da san sang tai nut Tai App Desktop PC!" -ForegroundColor Green
