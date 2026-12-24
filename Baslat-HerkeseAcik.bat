@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo KlinikRehber HERKESE ACIK mod (cok kullanici) baslatiliyor...
echo Tarayicida http://localhost:4173 adresini acin. Yerel agdaki cihazlar http://BILGISAYAR-IP:4173 kullanabilir.
echo ONEMLI: Bu modu yalnizca guvendiginiz agda kullanin; internet acmak icin HTTPS'li sunucu (Docker/Render) kullanin.
set KLINIK_PUBLIC=1
set HOST=0.0.0.0
set PORT=4173
set KLINIK_COOKIE_SECURE=0
node server.mjs --no-open
pause
