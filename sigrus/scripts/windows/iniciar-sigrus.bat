@echo off
rem Inicia o SIGRUS e o reinicia sozinho se cair. Registrado como tarefa de inicialização por instalar-tarefas.ps1
cd /d "%~dp0..\..\backend"
:loop
echo [%date% %time%] iniciando SIGRUS >> "%~dp0sigrus.log"
call npm start >> "%~dp0sigrus.log" 2>&1
echo [%date% %time%] SIGRUS encerrou (codigo %errorlevel%). Reiniciando em 10s... >> "%~dp0sigrus.log"
timeout /t 10 /nobreak >nul
goto loop
