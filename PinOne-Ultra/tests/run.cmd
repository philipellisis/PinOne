@echo off
rem Builds and runs the PC tests with Visual Studio's compiler. Output goes to the temp folder.
setlocal
for /f "usebackq delims=" %%i in (`"%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe" -latest -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do set VS=%%i
if not defined VS echo Visual Studio with C++ tools not found & exit /b 1
call "%VS%\VC\Auxiliary\Build\vcvars64.bat" >nul || exit /b 1
set OUT=%TEMP%\pinone-tests
if not exist "%OUT%" mkdir "%OUT%"
cd /d "%~dp0"
cl /nologo /EHsc /std:c++17 /W3 /I.. led_test.cpp ..\LedProtocol.cpp /Fo"%OUT%\\" /Fe"%OUT%\led_test.exe" || exit /b 1
"%OUT%\led_test.exe"
