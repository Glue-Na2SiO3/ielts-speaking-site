@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo  [!] Run 启动网站.bat once first to install the environment.
  pause
  exit /b 1
)
.venv\Scripts\python.exe tools\pack.py
pause
