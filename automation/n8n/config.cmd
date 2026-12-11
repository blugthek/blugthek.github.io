@echo off
REM ---------------------------------------------------------------------------
REM  AI Food Assistant - n8n settings for this server
REM  Fill in the values marked FILL IN, then run start-n8n.cmd
REM  Do not put spaces around the = sign.
REM ---------------------------------------------------------------------------

REM IP or host name of this server. Use 127.0.0.1 if you open n8n on this machine only.
set "SERVER_IP=192.168.1.10"

REM Port n8n listens on.
set "PORT=5678"

REM Sheet CSV address. Google Sheets: File > Share > Publish to web > clean_data > CSV.
REM The one below is a placeholder and will not work until you replace SHEET_ID.
set "N8N_SHEET_CSV_URL=https://docs.google.com/spreadsheets/d/SHEET_ID/gviz/tq?tqx=out:csv&sheet=clean_data"

REM Optional. Only used if you turn on the last node "Post top 3 to webhook".
set "N8N_RESULT_WEBHOOK=http://127.0.0.1:9999/food-top3"

REM Login cookie. n8n sends the login cookie over HTTPS only when this is true.
REM Set true when you put n8n behind HTTPS. Keep false only on a trusted network.
set "N8N_SECURE_COOKIE=false"
