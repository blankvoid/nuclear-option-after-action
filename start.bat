@echo off
rem After Action: double-click to start it and open it in your browser.
rem Needs Python 3.7 or newer (python.org, or: winget install Python.Python.3.12).
cd /d "%~dp0"
title After Action
rem The Windows zip brings its own Python, in python\
if exist "%~dp0python\python.exe" ("%~dp0python\python.exe" server.py --open %* & goto :end)
py -3 -c "" >nul 2>nul && (py -3 server.py --open %* & goto :end)
python -c "" >nul 2>nul && (python server.py --open %* & goto :end)
echo.
echo  Python wasn't found, so After Action can't list your recordings or find the game.
echo  Install Python 3 from https://www.python.org/downloads/ (tick "Add python.exe to PATH"),
echo  or run:  winget install Python.Python.3.12
echo.
echo  Opening the page without it: drop a recording onto it, and use OPEN, then
echo  CHOOSE GAME FOLDER... for the maps.
start "" "%~dp0index.html"
:end
pause
