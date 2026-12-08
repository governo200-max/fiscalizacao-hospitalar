@echo off
rem Backup diário do banco. Senha do PostgreSQL: arquivo %APPDATA%\postgresql\pgpass.conf (veja docs/INSTALACAO_WINDOWS.md)
rem Ajuste PGBIN e DESTINO se necessário. DESTINO deve ser OUTRO disco/pasta de rede, não o mesmo disco do banco.
set "PGBIN=C:\Program Files\PostgreSQL\16\bin"
set "DESTINO=D:\backup-sigrus"
if not exist "%DESTINO%" mkdir "%DESTINO%"
for /f %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd_HHmm"') do set STAMP=%%i
"%PGBIN%\pg_dump.exe" -h 127.0.0.1 -U sigrus -Fc -f "%DESTINO%\sigrus_%STAMP%.dump" sigrus
if errorlevel 1 ( echo [%date% %time%] FALHA no backup >> "%DESTINO%\backup.log" ) else ( echo [%date% %time%] backup ok sigrus_%STAMP%.dump >> "%DESTINO%\backup.log" )
rem mantém 30 dias
forfiles /p "%DESTINO%" /m sigrus_*.dump /d -30 /c "cmd /c del @path" 2>nul
