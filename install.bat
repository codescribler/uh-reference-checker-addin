@echo off
title UH Reference Checker - Installer

echo.
echo   UH Reference Checker - Word Add-in
echo   ====================================
echo.
echo   This installer will:
echo     - Download the latest manifest from GitHub Pages
echo     - Create a local network share for it
echo     - Register the add-in with Word
echo.
echo   It needs administrator rights to create the share.
echo.
pause

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$tmp = Join-Path $env:TEMP 'uhrc-install.ps1';" ^
  "try { Invoke-WebRequest -UseBasicParsing -Uri 'https://codescribler.github.io/uh-reference-checker-addin/install.ps1' -OutFile $tmp }" ^
  "catch { Write-Host 'Could not download installer script:' $_.Exception.Message -ForegroundColor Red; pause; exit 1 };" ^
  "Start-Process powershell -Verb RunAs -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File',$tmp)"

exit /b
