# start-dev.ps1 — launches the whole លុយខ្ញុំ dev stack and prints the public URL.
# Run from the project root:   .\start-dev.ps1
# It opens the backend, frontend, and optional AI service. The named Cloudflare connector is
# managed by the Windows Cloudflared service and must already publish localhost:4200.

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$publicUrl = "https://luyknhom.hannsovanvathana.com"

Write-Host "`n=== Starting លុយខ្ញុំ dev stack ===" -ForegroundColor Cyan

# Cleanup orphaned processes from previous runs to free ports (ignore errors)
Write-Host "Cleaning up old processes..." -ForegroundColor Gray
taskkill /F /IM node.exe /T 2>$null

# 1) Backend (ASP.NET Core) on http://localhost:5025
Write-Host "1/3  Backend  -> http://localhost:5025"
Start-Process powershell -ArgumentList "-NoExit","-Command","cd '$root\backend'; dotnet run --launch-profile http" | Out-Null



# 2) Frontend (Angular dev server) on http://localhost:4200
Write-Host "2/4  Frontend -> http://localhost:4200"
Start-Process powershell -ArgumentList "-NoExit","-Command","cd '$root\frontend\luy-knhom'; npm start" | Out-Null

# 3) Python AI service (voice STT/TTS + product image enhance) on http://localhost:8000.
#    Without it, bot voice messages and the rembg enhance fallback silently no-op.
if (Test-Path "$root\ai-service\venv\Scripts\python.exe") {
  Write-Host "3/4  AI svc   -> http://localhost:8000"
  Start-Process powershell -ArgumentList "-NoExit","-Command","cd '$root\ai-service'; .\venv\Scripts\python.exe main.py" | Out-Null
} else {
  Write-Host "3/4  AI svc   SKIPPED - ai-service\venv not found (voice + image enhance disabled)" -ForegroundColor Yellow
}

# 4) The named Cloudflare connector is intentionally not restarted here. Restarting it would
# interrupt the stable hostname and is unnecessary because it runs as a Windows service.
Write-Host "4/4  Tunnel   -> $publicUrl"
$cloudflaredService = Get-Service -Name "Cloudflared" -ErrorAction SilentlyContinue

Write-Host "`n=========================================================" -ForegroundColor Green
if ($cloudflaredService -and $cloudflaredService.Status -eq "Running") {
  Write-Host " PUBLIC URL (configured once in BotFather Mini App URL):" -ForegroundColor Green
  Write-Host "   $publicUrl" -ForegroundColor Yellow
} else {
  Write-Host " Cloudflared service is not running. Start the Cloudflared Windows service after configuring the public hostname." -ForegroundColor Red
}
Write-Host "=========================================================" -ForegroundColor Green
Write-Host "`nBackend may take ~10-20s and frontend ~10s to finish compiling."
Write-Host "Keep the app windows and Cloudflared service running while testing in Telegram.`n"
