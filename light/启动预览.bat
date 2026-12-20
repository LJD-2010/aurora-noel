@echo off
chcp 65001 >nul
cd /d "%~dp0"
set PORT=8899

rem 摄像头（头瞄 / 手势）只在 https 或 localhost 下才被浏览器允许，
rem 所以这里起一个只监听本机的静态服务，再自动打开浏览器。

where python >nul 2>nul
if %errorlevel%==0 (
  start "" http://127.0.0.1:%PORT%/
  python -m http.server %PORT% --bind 127.0.0.1
  goto :eof
)

where py >nul 2>nul
if %errorlevel%==0 (
  start "" http://127.0.0.1:%PORT%/
  py -m http.server %PORT% --bind 127.0.0.1
  goto :eof
)

echo.
echo 这台电脑上没找到 Python。
echo 直接双击 index.html 也能看圣诞树，但摄像头相关的（头瞄 / 手势）浏览器会拒绝。
echo.
pause
