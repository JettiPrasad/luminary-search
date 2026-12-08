@echo off
setlocal enabledelayedexpansion

echo ============================================================================
echo   Luminary Search - Local Semantic Document Intelligence Engine
echo ============================================================================
echo.

set "ROOT_DIR=%~dp0"
set "VENV_PY=%ROOT_DIR%backend\.venv\Scripts\python.exe"

if not exist "%VENV_PY%" (
    echo [ERROR] Python virtual environment not found at "%VENV_PY%".
    echo Run: python -m venv backend\.venv ^&^& backend\.venv\Scripts\pip.exe install -r backend\requirements.txt
    pause
    exit /b 1
)

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not on PATH.
    pause
    exit /b 1
)

if not exist "%ROOT_DIR%frontend\node_modules" (
    echo [INFO] Installing frontend dependencies...
    pushd "%ROOT_DIR%frontend"
    call npm install
    if errorlevel 1 (
        echo [ERROR] npm install failed.
        popd
        pause
        exit /b 1
    )
    popd
)

echo [1/2] Starting FastAPI Backend on http://127.0.0.1:8000 ...
start "Luminary Backend (FastAPI)" cmd /k "cd /d "%ROOT_DIR%backend" && "%VENV_PY%" -m uvicorn app.main:app --host 127.0.0.1 --port 8000"

echo [2/2] Starting Vite Frontend on http://127.0.0.1:5173 ...
start "Luminary Frontend (Vite)" cmd /k "cd /d "%ROOT_DIR%frontend" && npm run dev -- --host 127.0.0.1 --port 5173"

echo.
echo ============================================================================
echo   Services launched in separate windows:
echo   - Web UI:      http://127.0.0.1:5173
echo   - API Docs:    http://127.0.0.1:8000/docs
echo   Close the two opened terminal windows to stop the servers.
echo ============================================================================
echo.
