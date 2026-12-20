@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
 echo Node.js 22 or newer is required. Install it from https://nodejs.org
 pause
 exit /b 1
)
start "StudyPilot server" cmd /k "npm run web"
timeout /t 2 /nobreak >nul
start "" http://127.0.0.1:3000
