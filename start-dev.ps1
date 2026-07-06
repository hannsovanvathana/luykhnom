# start-dev.ps1 — launches the whole លុយខ្ញុំ dev stack and prints the public URL.
# Run from the project root:   .\start-dev.ps1
# It opens up to 4 windows (backend, frontend, AI service, tunnel) and prints the URL to paste into BotFather.

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$cloudflared = "C:\Program Files (x86)\cloudflared\cloudflared.exe"

Write-Host "`n=== Starting លុយខ្ញុំ dev stack ===" -ForegroundColor Cyan

# Cleanup orphaned processes from previous runs to free ports (ignore errors)
Write-Host "Cleaning up old processes..." -ForegroundColor Gray
taskkill /F /IM node.exe /T 2>$null
taskkill /F /IM cloudflared.exe /T 2>$null

# 1) Backend (ASP.NET Core) on http://localhost:5023
Write-Host "1/3  Backend  -> http://localhost:5023"
Start-Process powershell -ArgumentList "-NoExit","-Command","cd '$root\backend'; dotnet run" | Out-Null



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

# 4) Cloudflare quick tunnel -> :4200, capture the public URL
Write-Host "4/4  Tunnel   -> cloudflared (capturing public URL...)"
$log = Join-Path $env:TEMP "luyknhom-tunnel.log"
if (Test-Path $log) { Remove-Item $log -Force }
Start-Process $cloudflared -ArgumentList "tunnel","--url","http://localhost:4200" -RedirectStandardError $log -RedirectStandardOutput "$log.out" -WindowStyle Hidden | Out-Null

# Wait for the URL to appear in the log (quick tunnels print it within ~10s)
$publicUrl = $null
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Seconds 1
  if (Test-Path $log) {
    $m = Select-String -Path $log -Pattern "https://[a-z0-9-]+\.trycloudflare\.com" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($m) { $publicUrl = $m.Matches[0].Value; break }
  }
}

Write-Host "`n=========================================================" -ForegroundColor Green
if ($publicUrl) {
  Write-Host " PUBLIC URL (paste into BotFather Mini App URL):" -ForegroundColor Green
  Write-Host "   $publicUrl" -ForegroundColor Yellow
} else {
  Write-Host " Tunnel URL not captured yet. Check the tunnel window/log:" -ForegroundColor Red
  Write-Host "   $log"
}
Write-Host "=========================================================" -ForegroundColor Green
Write-Host "`nBackend may take ~10-20s and frontend ~10s to finish compiling."
Write-Host "Keep all windows open while testing in Telegram.`n"
