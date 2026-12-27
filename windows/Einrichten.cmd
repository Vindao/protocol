@echo off
rem Sets up Vindao on Windows: Node.js, dependencies and a desktop icon. Safe to run again.
setlocal
chcp 65001 >nul
title Vindao einrichten
cd /d "%~dp0.."
if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%ProgramFiles%\nodejs;%PATH%"

call :node_ok && goto dependencies
echo Node.js wird installiert. Bitte bestätige die Nachfrage von Windows.
winget install --id OpenJS.NodeJS.LTS --exact --accept-source-agreements --accept-package-agreements
set "PATH=%ProgramFiles%\nodejs;%PATH%"
call :node_ok && goto dependencies
echo.
echo Node.js 24 oder neuer fehlt. Bitte installiere es von https://nodejs.org und starte diese Datei noch einmal.
goto failed

:dependencies
echo Vindao wird vorbereitet. Das dauert etwa eine Minute.
call npm ci --omit=dev --no-fund --no-audit
if errorlevel 1 goto failed

set "VINDAO_START=%~dp0Vindao.cmd"
powershell -NoProfile -Command "$s = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Vindao.lnk')); $s.TargetPath = $env:VINDAO_START; $s.WindowStyle = 7; $s.IconLocation = 'shell32.dll,13'; $s.Save()"
if errorlevel 1 goto failed

echo.
echo Fertig. Starte Vindao mit dem Symbol auf dem Desktop.
if not defined CI pause
exit /b 0

:failed
echo.
echo Das hat nicht geklappt. Die Meldungen oben sagen, warum.
if not defined CI pause
exit /b 1

:node_ok
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" >nul 2>nul
exit /b %errorlevel%
