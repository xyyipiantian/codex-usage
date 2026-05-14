@echo off
setlocal EnableExtensions

set "REPO_DIR=%~1"
set "MODE=%~2"

if not defined REPO_DIR (
  echo Usage: %~nx0 ^<local-private-repo-path^> [--commit]
  exit /b 1
)

if not exist "%REPO_DIR%\.git" (
  echo [ERROR] Git repository not found: "%REPO_DIR%"
  exit /b 1
)

set "BACKUP_DIR=%REPO_DIR%"
call "%~dp0backup-codex.bat" "%BACKUP_DIR%"
if errorlevel 1 exit /b 1

echo.
echo Backup synced into:
echo "%BACKUP_DIR%"

if /I "%MODE%"=="--commit" (
  pushd "%REPO_DIR%" >nul
  git add -A
  git commit -m "Update Codex history backup" 2>nul
  if errorlevel 1 (
    echo No new backup changes to commit, or git commit was skipped.
  ) else (
    echo Git commit created successfully.
  )
  echo To upload, run:
  echo git push
  popd >nul
)

exit /b 0
