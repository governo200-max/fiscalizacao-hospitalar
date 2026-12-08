# Execute como ADMINISTRADOR (PowerShell):  Set-ExecutionPolicy -Scope Process Bypass; .\instalar-tarefas.ps1
$ErrorActionPreference = 'Stop'
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path

$a1 = New-ScheduledTaskAction -Execute "$dir\iniciar-sigrus.bat"
$t1 = New-ScheduledTaskTrigger -AtStartup
$s1 = New-ScheduledTaskSettingsSet -RestartCount 5 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable
Register-ScheduledTask -TaskName 'SIGRUS - servidor' -Action $a1 -Trigger $t1 -Settings $s1 -User 'SYSTEM' -RunLevel Highest -Force | Out-Null

$a2 = New-ScheduledTaskAction -Execute "$dir\backup-sigrus.bat"
$t2 = New-ScheduledTaskTrigger -Daily -At 2:00am
Register-ScheduledTask -TaskName 'SIGRUS - backup diario' -Action $a2 -Trigger $t2 -User 'SYSTEM' -RunLevel Highest -Force | Out-Null

Write-Host 'Tarefas criadas. Para iniciar agora: Start-ScheduledTask -TaskName "SIGRUS - servidor"'
