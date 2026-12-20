@echo off
setlocal
cd /d "%~dp0"
set "OPENBLAS_NUM_THREADS=2"
set "RUNNER=.venv\Scripts\python.exe"
if exist "%RUNNER%" goto check
echo Setting up VectorCompress for the first time...
py -3 -m venv .venv
if errorlevel 1 python -m venv .venv
if not exist "%RUNNER%" goto failed
:check
"%RUNNER%" -c "import streamlit, PIL, numpy, matplotlib, plotly, pandas, skimage, threadpoolctl, qrcode" >nul 2>&1
if not errorlevel 1 goto launch
echo Installing packages. Please stay connected to the internet.
"%RUNNER%" -m pip install -r requirements.txt
if errorlevel 1 goto failed
:launch
echo Opening VectorCompress at http://127.0.0.1:8531
echo Keep this window open while playing. Press Ctrl+C to stop.
"%RUNNER%" -m streamlit run app.py --server.address=127.0.0.1 --server.port=8531 --server.headless=false --browser.serverAddress=127.0.0.1
if not errorlevel 1 exit /b 0
:failed
echo Please check the message above. Use Python 3.11 or 3.12 and extract the entire ZIP before starting.
pause
exit /b 1
