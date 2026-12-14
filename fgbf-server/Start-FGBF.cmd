@echo off
setlocal
cd /d "%~dp0"
if not exist "..\index.html" goto fail
docker info >nul 2>&1 || goto fail
if not exist .env powershell -NoProfile -Command "$ErrorActionPreference='Stop'; $rng=[Security.Cryptography.RandomNumberGenerator]::Create(); function NewLocalSecret { $b=New-Object byte[] 32; $rng.GetBytes($b); [BitConverter]::ToString($b).Replace('-','') }; @('DB_PASSWORD='+(NewLocalSecret),'SYNC_TOKEN='+(NewLocalSecret)) | Set-Content .env -Encoding ASCII"
if not exist .env goto fail
docker compose up --build -d || goto fail
powershell -NoProfile -Command "foreach($i in 1..45){try{if((Invoke-RestMethod http://127.0.0.1:8000/api/health -TimeoutSec 2).ready){exit 0}}catch{}; Start-Sleep 1}; exit 1" || goto fail
start "" "http://127.0.0.1:8000/"
exit /b 0
:fail
echo Check Docker Desktop is running with Linux containers and the full FGBF branch is extracted. See errors above.
pause
exit /b 1
