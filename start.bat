
@echo off
title GroqAI - Social Minecraft Bot
color 0A

cd /d "%~dp0"

echo.
echo  =====================================
echo          GROQAI - SOCIAL MINECRAFT BOT
echo  =====================================
echo.

if not exist "index.js" (
    echo [ERROR] No se encontro index.js
    echo Coloca este BAT en la carpeta de GroqAI.
    pause
    exit /b 1
)

if not exist ".env" (
    echo [ERROR] No se encontro el archivo .env
    pause
    exit /b 1
)

where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js no esta instalado o no esta en PATH.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo [INFO] Instalando dependencias...
    call npm install
    if errorlevel 1 (
        echo [ERROR] Fallo la instalacion.
        pause
        exit /b 1
    )
)

echo [INFO] Iniciando GroqAI...
echo.

call npm start

echo.
echo [INFO] GroqAI se ha detenido.
pause
