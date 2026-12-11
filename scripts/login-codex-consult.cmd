@echo off
setlocal
set "CODEX_HOME=%USERPROFILE%\.portrait-studio\codex-consult-home"
if not exist "%CODEX_HOME%" mkdir "%CODEX_HOME%"
if not exist "%CODEX_HOME%\" exit /b 1
powershell.exe -NoLogo -NoProfile -Command "$ErrorActionPreference='Stop'; $pkg=Get-AppxPackage -Name OpenAI.Codex | Sort-Object Version -Descending | Select-Object -First 1; $cli=Join-Path $pkg.InstallLocation 'app\resources\codex.exe'; if(!(Test-Path -LiteralPath $cli -PathType Leaf)){throw 'Official Codex executable unavailable'}; & $cli login; exit $LASTEXITCODE"
if errorlevel 1 pause
