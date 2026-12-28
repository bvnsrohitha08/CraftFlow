@echo off
title CraftFlow - Start
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\Start-CraftFlow.ps1"
if errorlevel 1 pause
