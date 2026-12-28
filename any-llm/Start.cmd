@echo off
title Job search app
if not exist "%~dp0..\shared\server.ps1" (
  echo Part of the app is missing. If you opened this from inside a ZIP file,
  echo right-click the ZIP, choose Extract All, then start it from the extracted folder.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0..\shared\server.ps1" -App any-llm
if errorlevel 1 pause
