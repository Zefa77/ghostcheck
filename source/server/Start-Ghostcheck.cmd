@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Ghostcheck needs Node.js 22 or newer.
  pause
  exit /b 1
)
echo Open http://127.0.0.1:4177 in your browser once Ghostcheck is ready.
echo Refresh the page after edits. Server code changes restart Ghostcheck automatically.
node --watch server.mjs
pause
