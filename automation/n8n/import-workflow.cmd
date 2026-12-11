@echo off
REM ---------------------------------------------------------------------------
REM  Import automation/n8n-food-ranking.json into this n8n instance.
REM  Run it once after the first start. Then open n8n and activate the workflow.
REM  Usage:  import-workflow.cmd
REM ---------------------------------------------------------------------------
setlocal enableextensions
cd /d "%~dp0"

if not exist "%~dp0config.cmd" (
  echo [ERROR] config.cmd is missing.
  exit /b 1
)
set "SERVER_IP="
set "PORT="
set "N8N_SHEET_CSV_URL="
set "N8N_RESULT_WEBHOOK="
set "N8N_SECURE_COOKIE="
call "%~dp0config.cmd"

set "N8N_USER_FOLDER=%~dp0data"
set "WF=%~dp0..\n8n-food-ranking.json"

if not exist "%WF%" (
  echo [ERROR] Workflow file not found: %WF%
  exit /b 2
)

echo  Importing %WF%
call n8n import:workflow --input="%WF%"
if errorlevel 1 (
  echo [ERROR] Import failed. Is n8n installed? Run start-n8n.cmd once first.
  exit /b 3
)

echo.
echo  [OK] Workflow imported. Open n8n, click the workflow, check the sheet URL,
echo       then press Execute Workflow. Press Save, then switch Active on.
