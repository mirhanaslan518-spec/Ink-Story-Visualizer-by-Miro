@echo off
rem Builds the Windows app (an installer and a portable .exe). Needs Node.js from https://nodejs.org
rem The first run downloads about 200 MB, and takes a few minutes.
cd /d "%~dp0"

call npm install
if errorlevel 1 goto :fail
call npm run build
if errorlevel 1 goto :fail
cd desktop
call npm install
if errorlevel 1 goto :fail
call npm run dist
if errorlevel 1 goto :fail

echo.
echo Done. Your app is in the "desktop\release" folder.
explorer release
goto :end

:fail
echo.
echo Something went wrong. See the messages above. (Tip: if you see a "symbolic link" error, turn on
echo Windows "Developer Mode" in Settings, or right-click this file and "Run as administrator".)

:end
pause
