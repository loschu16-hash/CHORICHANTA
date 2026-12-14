@echo off
rem CHORICHANTA - demo jugable en la terminal (doble clic para abrir).
rem No instala nada: usa Node.js y las dependencias que ya estan en esta carpeta.
chcp 65001 >nul
title CHORICHANTA - demo
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo No se encontro Node.js. Instalalo desde https://nodejs.org ^(version 22 o mas nueva^) y volve a abrir este archivo.
  pause
  exit /b 1
)
if not exist "node_modules\tsx" (
  echo Faltan las dependencias del proyecto. Abri una terminal en esta carpeta y corre una sola vez: npm install
  pause
  exit /b 1
)
echo.
echo  ==========================================================
echo   CHORICHANTA - simulador politico argentino (version demo)
echo  ==========================================================
echo   Sos el presidente. Comandos utiles:
echo     estado      como esta el pais
echo     acciones    todo lo que podes hacer
echo     previa X    que pasaria y si es legal, sin hacerlo
echo     hacer X     hacerlo  (ej: hacer fiscal.acuerdo_fmi monto=10000 instrumento=ley)
echo     avanzar 7   que pase una semana
echo     guardar partidas\demo.json   /   salir
echo.
set "CARGAR="
if exist "partidas\demo.json" (
  set /p RESP="Hay una partida guardada en partidas\demo.json. La cargo? (s/n): "
)
if /i "%RESP%"=="s" set "CARGAR=--cargar partidas\demo.json"
call npm.cmd run jugar --silent -- %CARGAR%
echo.
echo Fin de la partida. Para guardar la proxima vez, escribi: guardar partidas\demo.json
pause
