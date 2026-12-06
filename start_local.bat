@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title Bia Hoi POS - Local Server

python --version >nul 2>&1
if %errorlevel%==0 goto :run_python

py -3 --version >nul 2>&1
if %errorlevel%==0 goto :run_py

node -v >nul 2>&1
if %errorlevel%==0 goto :run_node

goto :run_powershell

:run_python
python "%~dp0scripts\local_server.py" %*
if not %errorlevel%==0 goto :failed
goto :eof

:run_py
py -3 "%~dp0scripts\local_server.py" %*
if not %errorlevel%==0 goto :failed
goto :eof

:run_node
node "%~dp0scripts\local_server.cjs" %*
if not %errorlevel%==0 goto :failed
goto :eof

:run_powershell
set "PS_ARGS="
if /I "%~1"=="--no-browser" set "PS_ARGS=-NoBrowser"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\local_server.ps1" %PS_ARGS%
if not %errorlevel%==0 goto :failed
goto :eof

:failed
echo.
echo [LOI] Khong the khoi dong may chu cuc bo. Vui long kiem tra thong bao loi phia tren.
pause
exit /b 1
