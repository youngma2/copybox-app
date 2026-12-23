@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "PY=python\python.exe"
if not exist "%PY%" set "PY=py"
"%PY%" -m pip install --quiet --disable-pip-version-check -r requirements.txt
"%PY%" copybox_backup.py setup
echo.
pause
