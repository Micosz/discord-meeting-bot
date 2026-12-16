@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js not found. Install it from https://nodejs.org first. & pause & exit /b 1)
if not exist node_modules (
  echo Installing for the first time...
  call npm install --omit=dev || (pause & exit /b 1)
)
if not exist .env copy .env.example .env >nul
echo Closing this window stops the bot.
node src/index.js
pause
