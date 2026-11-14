@echo off
setlocal
cd /d "%~dp0"
set "GRADLE_CMD=gradle"
where gradle >nul 2>nul
if errorlevel 1 (
  set "GRADLE_CMD=%USERPROFILE%\gradle\gradle-8.14.3\bin\gradle.bat"
  if not exist "%USERPROFILE%\gradle\gradle-8.14.3\bin\gradle.bat" (
    echo Gradle not found in PATH or expected manual-install folder.
    echo Check Gradle location or run the full gradle.bat path.
    pause
    exit /b 1
  )
)
call "%GRADLE_CMD%" clean build
if errorlevel 1 exit /b 1
echo Plugin JAR: build\libs\swelly-browser-bridge-2.0.0.jar
pause
