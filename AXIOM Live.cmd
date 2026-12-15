@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if not exist "node_modules\electron\dist\electron.exe" (
  echo Run npm.cmd ci in this folder first.
  pause
  exit /b 1
)
if not exist "build\node\src\desktop\main.js" (
  call npm.cmd run build
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
call npm.cmd run start:live
if errorlevel 1 pause
