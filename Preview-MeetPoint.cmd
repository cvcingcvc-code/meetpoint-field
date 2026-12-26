@echo off
setlocal EnableExtensions
chcp 65001 >nul
pushd "%~dp0" || goto :missing
where.exe node.exe >nul 2>nul || goto :node
node.exe scripts\start.mjs --bundled
if errorlevel 1 goto :failed
popd
exit /b 0

:node
echo 未找到 Node.js，请安装Node.js 24，重新打开本窗口。
echo 仅演示时也可以直接打开 dist\MeetPoint.html。
:failed
popd
pause
exit /b 1

:missing
echo 无法进入项目文件夹，请完整解压项目后重试。
pause
exit /b 1
