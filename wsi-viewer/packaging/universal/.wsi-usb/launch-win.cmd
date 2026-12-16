@echo off
setlocal
set "W=%~dp0win"
if not exist "%W%\" (
  echo This drive is missing the Windows folder. Contact the person who provided it.
  pause
  exit /b 1
)
if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" if exist "%W%\WSI-Hive-win-arm64-portable.exe" (
  start "" "%W%\WSI-Hive-win-arm64-portable.exe" & exit /b 0
)
if exist "%W%\WSI-Hive-win-x64-portable.exe" (
  start "" "%W%\WSI-Hive-win-x64-portable.exe" & exit /b 0
)
if exist "%W%\WSI-Hive-win-arm64-portable.exe" (
  start "" "%W%\WSI-Hive-win-arm64-portable.exe" & exit /b 0
)
for %%F in ("%W%\*portable*.exe" "%W%\*.exe") do (
  if exist "%%~fF" (
    start "" "%%~fF"
    exit /b 0
  )
)
echo This drive does not include the Windows app. Contact the person who provided it.
pause
exit /b 1
