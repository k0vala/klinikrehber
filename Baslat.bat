@echo off
chcp 65001 >nul
title KlinikRehber
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js bulunamadi.
  echo https://nodejs.org adresinden Node.js 20 veya ustunu kurup tekrar deneyin.
  echo.
  pause
  exit /b 1
)

echo KlinikRehber baslatiliyor... Tarayici otomatik acilacak.
echo Kapatmak icin bu pencerede Ctrl+C veya pencereyi kapatabilirsiniz.
echo.
node server.mjs
if errorlevel 1 pause
