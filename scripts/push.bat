@echo off
setlocal
rem 工作区 .keys 位于仓库（site/）之外：%~dp0 = site\scripts\，故上两级
set "KEYFILE=%~dp0..\..\.keys\gh_b64"
if not exist "%KEYFILE%" (
  echo [push.bat] missing %KEYFILE% - create it or use GH_TOKEN instead 1>&2
  exit /b 1
)
set /p B64=<"%KEYFILE%"
cd /d "%~dp0.."
git add -A
git -c user.name="WanMeng52" -c user.email="WanMeng52@users.noreply.github.com" commit -m "poster: daily update" 2>nul
git -c http.https://github.com/.extraheader="AUTHORIZATION: basic %B64%" push origin main
