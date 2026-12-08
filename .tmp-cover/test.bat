@echo off
cd /d "%~dp0"
ffmpeg.exe -version > version.txt 2>&1
