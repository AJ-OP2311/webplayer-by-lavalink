@echo off
cd /d "%~dp0"
if not exist "config.json" copy "config.example.json" "config.json" >nul
if not exist "node_modules" (call npm install || exit /b 1)
call npm run build || exit /b 1
call npm start
