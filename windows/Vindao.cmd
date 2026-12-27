@echo off
rem Starts Vindao and opens it in the browser. The desktop icon runs this file.
chcp 65001 >nul
title Vindao
cd /d "%~dp0.."
if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%ProgramFiles%\nodejs;%PATH%"
node src\client\cli.ts web --open
if errorlevel 1 pause
