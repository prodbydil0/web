@echo off
title prod.dil0 — Installer
echo ========================================================
echo   prod.dil0 Website V2.0 — Dependency Setup
echo ========================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ERROR] Node.js is not installed. Please install Node.js 20+ from https://nodejs.org/
  pause
  exit /b 1
)

if not exist ".env" (
  echo Creating .env from .env.example...
  copy ".env.example" ".env" >nul
)

echo Installing npm dependencies...
call npm install
if %errorlevel% neq 0 (
  echo [ERROR] npm install failed.
  pause
  exit /b 1
)

echo.
echo [OK] Installation complete! Run START-WEBSITE.bat to launch http://localhost:3000
pause
