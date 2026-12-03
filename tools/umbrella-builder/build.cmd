@echo off
setlocal
cd /d "%~dp0"

set "CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%CSC%" (
  echo [Umbrella Builder] csc.exe non trovato. Serve .NET Framework 4.8.
  if not defined UMBRELLA_BUILDER_NO_PAUSE pause
  exit /b 1
)

tasklist /FI "IMAGENAME eq UmbrellaBuilder.exe" /NH 2>NUL | "%SystemRoot%\System32\find.exe" /I "UmbrellaBuilder.exe" >NUL
if not errorlevel 1 (
  echo [Umbrella Builder] Chiudi UmbrellaBuilder.exe prima di ricompilare.
  if not defined UMBRELLA_BUILDER_NO_PAUSE pause
  exit /b 1
)

"%CSC%" /nologo /target:winexe /platform:anycpu /optimize+ ^
  /out:UmbrellaBuilder.exe ^
  /win32manifest:app.manifest ^
  /reference:System.dll ^
  /reference:System.Core.dll ^
  /reference:System.Windows.Forms.dll ^
  /reference:System.Drawing.dll ^
  /reference:System.Web.Extensions.dll ^
  UmbrellaBuilder.cs

if errorlevel 1 (
  echo.
  echo [Umbrella Builder] Compilazione non riuscita.
  if not defined UMBRELLA_BUILDER_NO_PAUSE pause
  exit /b 1
)

echo.
echo [Umbrella Builder] Pronto: %~dp0UmbrellaBuilder.exe
echo.
