@echo off
setlocal
pushd "%~dp0" || exit /b 1

set "EMSDK_QUIET=1"
where emcc.bat >nul 2>nul
if errorlevel 1 if exist ".web-emsdk\emsdk_env.bat" call ".web-emsdk\emsdk_env.bat"
where emcc.bat >nul 2>nul
if errorlevel 1 (
    echo Emscripten is required. Activate your SDK or install it in .web-emsdk. 1>&2
    goto failed
)

where npm.cmd >nul 2>nul
if errorlevel 1 (
    echo Node.js and npm are required. 1>&2
    goto failed
)

call npm.cmd --prefix web ci --cache "%CD%\.web-npm-cache" --no-audit --no-fund
if errorlevel 1 goto failed
call npm.cmd --prefix web run build
if errorlevel 1 goto failed

if not exist "web\dist\index.html" goto failed
if not exist "build\" mkdir "build"
if not exist "build\" goto failed

rem Build the ZIP beside its destination and replace the old archive only on success.
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; $source = (Resolve-Path -LiteralPath 'web/dist').Path; $zip = Join-Path (Resolve-Path -LiteralPath 'build').Path 'JWasm-web.zip'; $temp = $zip + '.' + [Guid]::NewGuid().ToString('N'); try { $archive = [IO.Compression.ZipFile]::Open($temp, 'Create'); try { foreach ($file in Get-ChildItem -LiteralPath $source -Recurse -File -Force) { $entry = $file.FullName.Substring($source.Length + 1).Replace([char]92, [char]47); [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.FullName, $entry) } } finally { $archive.Dispose() }; if ([IO.File]::Exists($zip)) { [IO.File]::Replace($temp, $zip, [NullString]::Value) } else { [IO.File]::Move($temp, $zip) } } finally { if ([IO.File]::Exists($temp)) { [IO.File]::Delete($temp) } }"
if errorlevel 1 goto failed

echo Archive ready: "%CD%\build\JWasm-web.zip"
popd
exit /b 0

:failed
echo Site build or packaging failed. 1>&2
popd
exit /b 1
