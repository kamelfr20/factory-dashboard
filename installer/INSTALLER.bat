@echo off
title Installation - Factory Dashboard
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Install-FactoryDashboard.ps1"
if errorlevel 1 ( echo Installation interrompue. & pause )
