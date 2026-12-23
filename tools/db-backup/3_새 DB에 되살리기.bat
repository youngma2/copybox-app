@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "PY=python\python.exe"
if not exist "%PY%" set "PY=py"
"%PY%" copybox_backup.py restore
echo.
pause
