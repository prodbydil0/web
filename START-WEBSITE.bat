@echo off
title prod.dil0 — Local Server (Port 3000)
echo ========================================================
echo   Starting prod.dil0 Platform on http://localhost:3000
echo   Admin Dashboard: http://localhost:3000/admin
echo ========================================================
echo.

if not exist ".env" (
  copy ".env.example" ".env" >nul
)

start "" http://localhost:3000
call npm run dev
pause
