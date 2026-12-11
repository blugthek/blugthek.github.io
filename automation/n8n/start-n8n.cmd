@echo off
REM ---------------------------------------------------------------------------
REM  Start n8n for the AI Food Assistant.
REM  Usage:  start-n8n.cmd          start the server
REM          start-n8n.cmd /check   print the settings and exit (no start)
REM ---------------------------------------------------------------------------
setlocal enableextensions
cd /d "%~dp0"

if not exist "%~dp0config.cmd" (
  echo [ERROR] config.cmd is missing. Copy it back into this folder.
  exit /b 1
)

REM Clear any values that came from the machine environment, then read config.cmd.
set "SERVER_IP="
set "PORT="
set "N8N_SHEET_CSV_URL="
set "N8N_RESULT_WEBHOOK="
set "N8N_SECURE_COOKIE="
call "%~dp0config.cmd"
if errorlevel 1 (
  echo [ERROR] config.cmd failed. Check it in Notepad.
  exit /b 1
)

if "%SERVER_IP%"=="" set SERVER_IP=127.0.0.1
if "%PORT%"=="" set PORT=5678
if "%N8N_SHEET_CSV_URL%"=="" echo [WARN] N8N_SHEET_CSV_URL is empty. The workflow will fail until you fill it in.

set "N8N_USER_FOLDER=%~dp0data"
set N8N_HOST=%SERVER_IP%
set N8N_PORT=%PORT%
set N8N_PROTOCOL=http
set WEBHOOK_URL=http://%SERVER_IP%:%PORT%/
set N8N_WEBHOOK_URL=http://%SERVER_IP%:%PORT%/
set GENERIC_TIMEZONE=Asia/Bangkok
set TZ=Asia/Bangkok
set N8N_DIAGNOSTICS_ENABLED=false
set N8N_VERSION_NOTIFICATIONS_ENABLED=false
set N8N_PERSONALIZATION_ENABLED=false
set N8N_LOG_LEVEL=info
set N8N_RUNNERS_ENABLED=true

echo.
echo  n8n for AI Food Assistant
echo  -------------------------
echo  URL          http://%SERVER_IP%:%PORT%
echo  Data folder  %N8N_USER_FOLDER%
echo  Sheet CSV    "%N8N_SHEET_CSV_URL%"
echo  Secure cookie  N8N_SECURE_COOKIE=%N8N_SECURE_COOKIE%
echo  Timezone     %TZ%
echo.

where node >nul 2>nul
if errorlevel 1 (
  if /i "%~1"=="/check" (
    echo  [check] Node.js: NOT FOUND
  ) else (
    echo [ERROR] Node.js is not installed. Install Node.js 20 or newer from https://nodejs.org
    exit /b 2
  )
) else (
  for /f "delims=" %%v in ('node -v') do echo  [check] Node.js: %%v
)

where n8n >nul 2>nul
if errorlevel 1 (
  echo  [check] n8n: not installed yet ^(start-n8n.cmd will install it^)
) else (
  for /f "delims=" %%v in ('n8n --version 2^>nul') do echo  [check] n8n: %%v
)

if /i "%~1"=="/check" (
  echo.
  echo  [check] Settings load fine. Nothing was started.
  exit /b 0
)

if not exist "data" mkdir "data"
if not exist "logs" mkdir "logs"

where n8n >nul 2>nul
if errorlevel 1 (
  echo  Installing n8n with npm. This takes a few minutes and needs the internet.
  call npm install -g n8n
  if errorlevel 1 (
    echo [ERROR] npm install failed. Run this window as Administrator, or install n8n by hand.
    exit /b 3
  )
)

echo  Starting n8n. Log file: logs\n8n.log
echo  First start: open the URL above, then create the owner account.
echo  Keep this window open. Press Ctrl+C to stop n8n.
echo.
call n8n start >> "logs\n8n.log" 2>&1
if errorlevel 1 (
  echo [ERROR] n8n stopped with an error. Read logs\n8n.log
  exit /b 4
)
