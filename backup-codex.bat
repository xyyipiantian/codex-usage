@echo off
setlocal EnableExtensions EnableDelayedExpansion

set "SCRIPT_DIR=%~dp0"
set "SOURCE_DIR=%USERPROFILE%\.codex"
set "TARGET_ROOT=%~1"

if not defined TARGET_ROOT set "TARGET_ROOT=%SCRIPT_DIR%backups\codex-history"

if not exist "%SOURCE_DIR%" (
  echo [ERROR] Source directory not found: "%SOURCE_DIR%"
  exit /b 1
)

for /f %%i in ('powershell -NoProfile -Command "Get-Date -Format \"yyyy-MM-dd_HHmmss\""') do set "STAMP=%%i"

set "SNAPSHOT_DIR=%TARGET_ROOT%\snapshots\snapshot-%STAMP%"
set "LATEST_DIR=%TARGET_ROOT%\latest"

call :copy_history "%SNAPSHOT_DIR%"
if errorlevel 1 exit /b 1

if exist "%LATEST_DIR%" rd /s /q "%LATEST_DIR%"
call :copy_history "%LATEST_DIR%"
if errorlevel 1 exit /b 1

echo.
echo Backup completed.
echo Source : "%SOURCE_DIR%"
echo Latest : "%LATEST_DIR%"
echo Saved  : "%SNAPSHOT_DIR%"
exit /b 0

:copy_history
set "DEST=%~1"
if not exist "%DEST%" mkdir "%DEST%"

if exist "%SOURCE_DIR%\sessions" (
  robocopy "%SOURCE_DIR%\sessions" "%DEST%\sessions" /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NP >nul
  if errorlevel 8 (
    echo [ERROR] Failed to copy sessions
    exit /b 1
  )
)

if exist "%SOURCE_DIR%\archived_sessions" (
  robocopy "%SOURCE_DIR%\archived_sessions" "%DEST%\archived_sessions" /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NP >nul
  if errorlevel 8 (
    echo [ERROR] Failed to copy archived_sessions
    exit /b 1
  )
)

if exist "%SOURCE_DIR%\session_index.jsonl" (
  copy /Y "%SOURCE_DIR%\session_index.jsonl" "%DEST%\session_index.jsonl" >nul
)

(
  echo backup_source=%SOURCE_DIR%
  echo backup_created_at=%DATE% %TIME%
  echo backup_scope=sessions,archived_sessions,session_index.jsonl
) > "%DEST%\backup-info.txt"

exit /b 0
