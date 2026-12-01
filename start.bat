@echo off
rem Double-click to run Ink Story Visualizer (needs Node.js from https://nodejs.org)
cd /d "%~dp0"
if not exist node_modules (
  echo Installing, first time only...
  call npm install
)
call npm start
