@echo off
setlocal EnableExtensions DisableDelayedExpansion

if "%~1"=="" if "%~2"=="" goto check
if /i "%~1"=="setup" if "%~2"=="" goto check
if /i "%~1"=="migrate-local" if "%~2"=="" goto check
if /i "%~1"=="pull" if "%~2"=="" goto check
if /i "%~1"=="export-changes" if not "%~2"=="" if "%~3"=="" (
    set "changeFile=%~f2"
    goto check
)
echo Usage: start-admin.bat [setup ^| migrate-local ^| pull ^| export-changes path]
echo Run setup once and after pulling updates. Run without arguments to start Admin.
exit /b 2

:check
where.exe npm.cmd >nul 2>&1
if errorlevel 1 (
    echo Node.js with npm is required. Open a new terminal after installing it.
    exit /b 1
)

pushd "%~dp0apps\admin"
if errorlevel 1 exit /b 1

if not exist ".env" (
    echo Create apps\admin\.env from apps\admin\.env.example and configure local MySQL.
    goto fail
)

rem Read admin settings from apps/admin/.env even when launched from a classroom shell.
set "PORT="
set "DATABASE_URL="
if /i "%~1"=="setup" goto setup
if /i "%~1"=="migrate-local" goto migrate
if /i "%~1"=="pull" goto pull
if /i "%~1"=="export-changes" goto export

if not exist ".next\BUILD_ID" (
    echo The admin production build is missing. Run start-admin.bat setup first.
    goto fail
)

set "NODE_ENV=production"
call npm.cmd start
goto finish

:setup
set "NODE_ENV="
call npm.cmd ci --include=dev
if errorlevel 1 goto fail
call npm.cmd run db:generate -- --generator adminClient
if errorlevel 1 goto fail
call npm.cmd run build
if errorlevel 1 goto fail
echo Admin setup complete. Run start-admin.bat to start it.
goto finish

:migrate
call npm.cmd exec -- prisma migrate deploy
goto finish

:pull
call npm.cmd run sync:instructors -- pull
goto finish

:export
call npm.cmd run sync:instructors -- export "%changeFile%"

:finish
set "exitCode=%errorlevel%"
popd
exit /b %exitCode%

:fail
popd
exit /b 1
