@echo off
cd /d "%~dp0"

set "RC=..\..\..\..\game\bin\win64\resourcecompiler.exe"

"%RC%" -i "practiceutils.js"
"%RC%" -i "practiceutils.xml"
"%RC%" -i "practiceutils_graph.xml"
"%RC%" -i "practiceutils_graph_lowfps.xml"
"%RC%" -i "practiceutils.css"

if exist "sounds" (
    for %%F in ("sounds\*") do (
        echo Compiling %%F
        "%RC%" -i "%%~fF"
    )
)

exit