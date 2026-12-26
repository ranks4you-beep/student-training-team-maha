@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
 echo Install Node.js 24 LTS from nodejs.org first.
 pause
 exit /b 1
)
echo Starting local demo with synthetic data only...
node --experimental-transform-types scripts/certificate-preview.mjs --open
pause
