@echo off
chcp 65001 >nul
title Finance Dashboard
cd /d "%~dp0pipeline"

rem Cerca Python: prima Anaconda, poi quello di sistema
set "PY=python"
if exist "%USERPROFILE%\anaconda3\python.exe" set "PY=%USERPROFILE%\anaconda3\python.exe"

rem Alla prima esecuzione installa le librerie necessarie
if not exist ".installato" (
  echo Installo le librerie Python necessarie, solo la prima volta...
  "%PY%" -m pip install -r requirements.txt
  if errorlevel 1 (
    echo.
    echo Installazione non riuscita. Controlla la connessione e riprova.
    pause
    exit /b 1
  )
  echo ok> ".installato"
)

"%PY%" run.py
pause
