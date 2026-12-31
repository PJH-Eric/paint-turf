@echo off
chcp 65001 >nul
title Paint Turf
cd /d "%~dp0"
set PORT=3140
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 22 or newer is required: https://nodejs.org
  pause
  exit /b 1
)
node -e "const m=Number(process.versions.node.split('.')[0]);process.exit(m>=22&&m<27?0:1)"
if errorlevel 1 (
  echo Node.js 22 to 26 is required. Current version:
  node --version
  pause
  exit /b 1
)
echo Starting Paint Turf at http://localhost:%PORT%
start "" http://localhost:%PORT%
node server.js
pause
