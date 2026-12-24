@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo KlinikRehber YEREL AG modu (tek kullanici, sifresiz) baslatiliyor...
echo Ayni Wi-Fi'deki telefonlardan http://BILGISAYAR-IP:4173 adresini kullanabilirsiniz.
echo ONEMLI: Bu modda giris yoktur; yalnizca guvendiginiz ev/ofis aginda kullanin.
echo Kalici herkese acik internet linki icin DEPLOY.md (Render/Docker + HTTPS) kullanin.
set HOST=0.0.0.0
set PORT=4173
node server.mjs --no-open
pause
