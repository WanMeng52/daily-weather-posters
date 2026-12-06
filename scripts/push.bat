@echo off
setlocal
set /p B64=<E:\Deepseek_wrok\.keys\gh_b64
cd /d E:\Deepseek_wrok\site
git add -A
git -c user.name="WanMeng52" -c user.email="WanMeng52@users.noreply.github.com" commit -m "poster: daily update" 2>nul
git -c http.https://github.com/.extraheader="AUTHORIZATION: basic %B64%" push origin main
