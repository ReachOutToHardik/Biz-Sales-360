@echo off
title Biz Sales 360
cd /d "%~dp0"
if not exist node_modules (
  echo Installing for the first time, please wait...
  call npm install
)
echo Preparing Biz Sales 360...
call npm run build
start "" http://localhost:3600
echo.
echo Biz Sales 360 is running at http://localhost:3600
echo Keep this window open while you use the software. Close it to stop.
call npm start
