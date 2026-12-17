@echo off
rem CHORICHANTA - el juego con pantallas, en el navegador (doble clic para abrir).
rem No instala nada: usa Node.js y las dependencias que ya estan en esta carpeta.
title CHORICHANTA
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo No se encontro Node.js. Instalalo desde https://nodejs.org ^(version 22 o mas nueva^) y volve a abrir este archivo.
  pause
  exit /b 1
)
if not exist "node_modules\react" (
  echo Faltan las dependencias del proyecto. Abri una terminal en esta carpeta y corre una sola vez: npm.cmd install
  pause
  exit /b 1
)
echo El juego se abre en el navegador. Deja esta ventana abierta mientras jugas; cerrala para terminar.
call npm.cmd run web --silent -- --open
pause
