@echo off
rem Starts OpenServiceBay on Windows. The first start makes a private Python folder (.venv) here and installs one package.
setlocal
title OpenServiceBay
cd /d "%~dp0"
if not exist server.py (
  echo Unzip the whole folder first, then open start.bat inside it.
  goto failed
)
set "OK=import sys; sys.exit(sys.version_info < (3, 9))"
if exist .venv\Scripts\python.exe .venv\Scripts\python.exe -c "%OK%" >nul 2>&1 && goto install
set "PY="
py -3 -c "%OK%" >nul 2>&1 && set "PY=py -3"
if not defined PY python -c "%OK%" >nul 2>&1 && set "PY=python"
if not defined PY (
  echo OpenServiceBay needs Python 3.9 or newer, and it was not found on this computer.
  echo Get it from https://www.python.org/downloads/ and tick "Add python.exe to PATH" while installing.
  echo Then open start.bat again.
  goto failed
)
echo First start: preparing. This can take a minute.
%PY% -m venv --clear .venv
if errorlevel 1 (
  echo Could not make the .venv folder here. Move OpenServiceBay to a folder you can write to, such as Documents.
  goto failed
)
:install
.venv\Scripts\python.exe -c "import cryptography" >nul 2>&1
if not errorlevel 1 goto run
.venv\Scripts\python.exe -m pip install --quiet --disable-pip-version-check -r requirements.txt
if errorlevel 1 (
  echo Could not install the package that locks customer data. Check the internet connection and open start.bat again.
  goto failed
)
:run
.venv\Scripts\python.exe server.py %*
if errorlevel 1 goto failed
exit /b 0
:failed
echo.
pause
exit /b 1
