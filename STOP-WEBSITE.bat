@echo off
title prod.dil0 — Stop Server
echo Stopping any Node.js process listening on port 3000...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":3000" ^| findstr "LISTENING"') do (
  echo Terminating PID %%a...
  taskkill /F /PID %%a >nul 2>nul
)
echo [OK] Port 3000 server stopped.
pause
