@echo off
cd /d "%~dp0"
if not exist "config.json" copy "config.example.json" "config.json" >nul
if not exist "node_modules" (
  echo Installing project dependencies...
  call npm install || exit /b 1
)
call npm run dev
