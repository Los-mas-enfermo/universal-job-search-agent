@echo off
title Job search app
if exist "%~dp0server.ps1" if exist "%~dp0..\shared\core.js" goto run
echo Part of the app is missing. If you opened this from inside a ZIP file,
echo right-click the ZIP, choose Extract All, then start it from the extracted folder.
pause
exit /b 1
:run
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1" -App any-llm
if errorlevel 1 pause
