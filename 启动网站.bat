@echo off
chcp 65001 >nul
cd /d "%~dp0"
title ManManShuo - IELTS Speaking

set "PY="
where py >nul 2>nul && set "PY=py"
if not defined PY ( where python >nul 2>nul && set "PY=python" )

if not defined PY (
  echo.
  echo  [!] Python not found. Please install Python 3.10+ from:
  echo      https://www.python.org/downloads/
  echo      Remember to tick "Add python.exe to PATH", then run this file again.
  echo.
  pause
  exit /b 1
)

if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" tools\bootstrap.py
) else (
  %PY% tools\bootstrap.py
)

echo.
pause
