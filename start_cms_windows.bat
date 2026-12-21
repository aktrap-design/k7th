@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
pushd "%~dp0" || goto folderError
echo K7TH STUDIO - Windows
where node.exe >nul 2>&1 || goto nodeError
node.exe -e "const [v,m]=process.versions.node.split('.').map(Number); process.exit(v>=21 || (v===20 && m>=3) || (v===18 && m>=17) ? 0 : 1)" || goto nodeError
if not exist "studio-launch.cjs" goto missing
if not exist "package-lock.json" goto missing
if not exist "admin-server.js" goto missing
echo 起動環境と画像変換機能を確認しています...
node.exe studio-launch.cjs --check
if errorlevel 11 goto failed
if not errorlevel 10 goto checked
where npm.cmd >nul 2>&1 || goto nodeError
echo 必要なパッケージをインストールしています。初回は時間がかかります。
call npm.cmd install --include=optional --no-save --no-audit --no-fund
if errorlevel 1 goto installError
goto launch

:checked
if errorlevel 1 goto failed
:launch
node.exe studio-launch.cjs
if errorlevel 1 goto failed
popd
exit /b 0

:missing
echo 起動ファイルが不足しています。GitHub Desktop で最新版を取得してください。
goto failed
:nodeError
echo Node.js または npm を確認してください。https://nodejs.org/ から LTS 版を導入し、再度起動してください。
goto failed
:installError
echo インストールできませんでした。ネット接続とフォルダの書き込み権限を確認してください。
:failed
popd
pause
exit /b 1
:folderError
echo プロジェクトフォルダを開けません。保存場所を確認してください。
pause
exit /b 1
