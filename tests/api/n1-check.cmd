@echo off
setlocal enabledelayedexpansion
set "LOG=%~dp0api-sql.log"
set "API=http://localhost:5246"

if not exist "%LOG%" (echo Log file not found: start the API with logging first. & exit /b 1)

echo N+1 check - each address is called once
echo A healthy address shows a small fixed number of queries.
echo ---------------------------------------------------------
call :check "/api/springs?lang=ar"                               "Places list, 15 places with photos"
call :check "/api/springs/01a25b35-8316-72d6-8bac-1d0ab96bdc3e?lang=en" "One place"
call :check "/api/discover-page?lang=ar"                         "Discover header and story"
call :check "/api/news?lang=ar"                                  "News list"
call :check "/api/events/upcoming?lang=ar"                       "Upcoming events"
call :check "/api/events/past?lang=ar"                           "Past events"
call :check "/api/notices?lang=ar"                               "Notices"
call :check "/api/notices/urgent?lang=ar"                        "Urgent notices"
call :check "/api/entries?kind=history&lang=ar"                  "Entries (history)"
call :check "/api/council?lang=ar"                               "Council members"
call :check "/api/site-settings?lang=ar"                         "Site settings"
call :check "/api/files/01a25b35-94fd-701b-9378-433317d2520f"    "One photo file"
echo ---------------------------------------------------------
echo Done. Run it twice: a number that changes between runs is background noise.
exit /b 0

:check
for /f %%c in ('findstr /c:"Executed DbCommand" "%LOG%" ^| find /c /v ""') do set before=%%c
curl -s -o NUL -w "%%{http_code}" "%API%%~1" > "%TEMP%\n1code.txt"
set /p code=<"%TEMP%\n1code.txt"
timeout /t 1 /nobreak >nul
for /f %%c in ('findstr /c:"Executed DbCommand" "%LOG%" ^| find /c /v ""') do set after=%%c
set /a n=after-before
echo [!code!] !n! queries  -  %~2
exit /b 0