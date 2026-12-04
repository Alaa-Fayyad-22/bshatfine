@echo off
setlocal
chcp 65001 >nul

REM ==================================================================
REM  Bshatfine - NEWS PHOTOS tests only - DEVELOPMENT ONLY (API on :5246)
REM  Gallery: add, order, move, remove, cover = photo #1, old cover API,
REM  versions, publish, archive, delete draft, 50-photo limit, no orphans.
REM  Uses ONLY the local test accounts. Never touches the real Admin account.
REM  Run it on its own, not right after api-tests.cmd (login rate limit).
REM ==================================================================
set "BASE=http://localhost:5246"
set "ADMIN_EMAIL=alaafayyadp1+admintest@gmail.com"
set "ADMIN_PASS=Test-Passphrase-2026-here"
set "EDITOR_EMAIL=alaafayyadp1+editortest@gmail.com"
set "EDITOR_PASS=Editor-Test-Pass-2026"
set "IMG="
set /a PASS=0, FAIL=0
set "Z=00000000-0000-0000-0000-000000000000"

set "WORK=%TEMP%\bsh-photo-tests"
if exist "%WORK%" rmdir /s /q "%WORK%"
mkdir "%WORK%"
pushd "%WORK%"

echo Bshatfine NEWS PHOTOS tests - %DATE% %TIME%

REM ---------- Test files ----------
if "%IMG%"=="" (
  curl -s -L -o test.jpg https://picsum.photos/800/600
  set "IMG=%WORK%\test.jpg"
)
if not exist "%WORK%\test.jpg" if not exist "%IMG%" (
  echo Could not get a test photo. Set IMG= at the top of the script to a JPG on your PC.
  goto :end
)
> fake.jpg echo hello

> login-admin.json  echo {"email":"%ADMIN_EMAIL%","password":"%ADMIN_PASS%"}
> login-editor.json echo {"email":"%EDITOR_EMAIL%","password":"%EDITOR_PASS%"}
> news-ok.json      echo {"translations":[{"language":"ar","title":"Photo suite AR","body":"Photo suite AR body"},{"language":"en","title":"Photo suite article","body":"Photo suite EN body"}]}

call :countfiles
set "FILES_BEFORE=%FILES%"

REM ==================================================================
echo.
echo === LOGIN ===
call :http 200 "Login - test Admin" POST "/api/auth/login" admin.txt login-admin.json
if not "%CODE%"=="200" (
  echo   STOPPED: the test Admin could not log in. 429 = wait one minute and run again.
  goto :end
)
call :http 200 "Login - test Editor" POST "/api/auth/login" editor.txt login-editor.json

call :http 201 "Create the test article" POST "/api/admin/news" admin.txt news-ok.json
call :json ".id"
set "N=%VAL%"
set "P=/api/admin/news/%N%/photos"
call :check ".photos.Count" "0" "New article - no photos"
call :check ".coverImageUrl" "null" "New article - no cover"

REM ==================================================================
echo.
echo === ADD PHOTOS ===
call :upload 401 "Add photo - not logged in" none.txt file "%IMG%" "%P%"
call :upload 404 "Add photo - unknown article" admin.txt file "%IMG%" "/api/admin/news/%Z%/photos"
call :upload 200 "Add photo 1" admin.txt file "%IMG%" "%P%"
call :check ".photos.Count" "1" "Photo 1 - article has 1 photo"
call :json ".photos[0].id"
set "P1=%VAL%"
call :json ".photos[0].url"
set "P1URL=%VAL%"
call :check ".coverImageUrl -eq $j.photos[0].url" "True" "Photo 1 - it is the cover"

call :upload 200 "Add photo 2 - Editor is allowed" editor.txt file "%IMG%" "%P%"
call :check ".photos.Count" "2" "Photo 2 - article has 2 photos"
call :json ".photos[1].id"
set "P2=%VAL%"
call :json ".photos[1].url"
set "P2URL=%VAL%"
call :check ".coverImageUrl" "%P1URL%" "Photo 2 - added at the end, cover unchanged"

call :upload 200 "Add photo 3" admin.txt file "%IMG%" "%P%"
call :json ".photos[2].id"
set "P3=%VAL%"
call :json ".photos[2].url"
set "P3URL=%VAL%"
call :check ".photos.Count" "3" "Photo 3 - article has 3 photos"

call :http 200 "Photo file - public download" GET "%P2URL%" - -
call :header "image/webp" 1 "Photo file - converted to WebP"

call :upload 400 "Add photo - fake image refused" admin.txt file fake.jpg "%P%"
call :upload 400 "Add photo - wrong form field name" admin.txt other "%IMG%" "%P%"
call :http 200 "Article after refused uploads" GET "/api/admin/news/%N%" admin.txt -
call :check ".photos.Count" "3" "Refused uploads - still 3 photos"

REM ==================================================================
echo.
echo === ORDER: move up and down ===
call :http 200 "Move photo 3 up" POST "%P%/%P3%/move?direction=up" admin.txt -
call :check ".photos[1].id" "%P3%" "Move up - photo 3 is now second"
call :check ".photos[2].id" "%P2%" "Move up - photo 2 is now third"
call :http 200 "Move photo 3 up again" POST "%P%/%P3%/move?direction=up" admin.txt -
call :check ".photos[0].id" "%P3%" "Move up - photo 3 is now first"
call :check ".coverImageUrl" "%P3URL%" "Move up - the first photo becomes the cover"
call :http 200 "Move the first photo up - nothing changes" POST "%P%/%P3%/move?direction=up" admin.txt -
call :check ".photos[0].id" "%P3%" "Move first up - still first"
call :http 200 "Move photo 3 down" POST "%P%/%P3%/move?direction=down" admin.txt -
call :check ".photos[0].id" "%P1%" "Move down - photo 1 is first again"
call :check ".coverImageUrl" "%P1URL%" "Move down - cover follows the new first photo"
call :http 200 "Move photo 3 up to the top again" POST "%P%/%P3%/move?direction=up" admin.txt -
call :http 400 "Move - unknown direction refused" POST "%P%/%P3%/move?direction=sideways" admin.txt -
call :http 400 "Move - missing direction refused" POST "%P%/%P3%/move" admin.txt -
call :http 404 "Move - unknown photo" POST "%P%/%Z%/move?direction=up" admin.txt -
call :http 404 "Move - unknown article" POST "/api/admin/news/%Z%/photos/%P3%/move?direction=up" admin.txt -
call :http 401 "Move - not logged in" POST "%P%/%P3%/move?direction=up" - -

REM ==================================================================
echo.
echo === REMOVE ===
call :http 401 "Remove photo - not logged in" DELETE "%P%/%P3%" - -
call :http 200 "Remove the cover photo, photo 3" DELETE "%P%/%P3%" admin.txt -
call :check ".photos.Count" "2" "Remove - 2 photos left"
call :check ".photos[0].id" "%P1%" "Remove - the next photo moves to first place"
call :check ".coverImageUrl" "%P1URL%" "Remove - the cover follows"
call :http 404 "Remove - the removed file is deleted" GET "%P3URL%" - -
call :http 404 "Remove - twice gives 404" DELETE "%P%/%P3%" admin.txt -
call :http 404 "Remove - unknown article" DELETE "/api/admin/news/%Z%/photos/%P1%" admin.txt -

REM ==================================================================
echo.
echo === OLD COVER API now works on photo 1 ===
call :upload 200 "Cover upload - replaces photo 1" admin.txt file "%IMG%" "/api/admin/news/%N%/cover"
call :check ".photos.Count" "2" "Cover upload - still 2 photos"
call :check ".photos[0].id" "%P1%" "Cover upload - same photo slot"
call :check ".coverImageUrl -ne '%P1URL%'" "True" "Cover upload - new cover file"
call :check ".coverImageUrl -eq $j.photos[0].url" "True" "Cover upload - cover is photo 1"
call :http 404 "Cover upload - the old photo 1 file is deleted" GET "%P1URL%" - -

REM ==================================================================
echo.
echo === VERSIONS: a photo change makes an open form stale ===
call :getver "/api/admin/news/%N%" admin.txt
> news-update.json echo {"translations":[{"language":"ar","title":"Photo suite AR","body":"Photo suite AR body"},{"language":"en","title":"Photo suite article","body":"Photo suite EN body"}],"version":%VER%}
call :upload 200 "Add photo 4 while a form is open" admin.txt file "%IMG%" "%P%"
call :check ".photos.Count" "3" "Photo 4 - article has 3 photos"
call :http 409 "Save the open form - stale version refused" PUT "/api/admin/news/%N%" admin.txt news-update.json

REM ==================================================================
echo.
echo === PUBLIC ARTICLE ===
call :http 200 "Publish" POST "/api/admin/news/%N%/publish" admin.txt -
call :json ".slug"
set "SLUG=%VAL%"
call :http 200 "Public article" GET "/api/news/%SLUG%?lang=ar" - -
call :check ".photos.Count" "3" "Public article - 3 photos"
call :check ".coverImageUrl -eq $j.photos[0].url" "True" "Public article - cover is photo 1"
call :check ".photos[0].url.StartsWith('/api/files/')" "True" "Public article - photo URLs point to the file endpoint"
call :http 200 "Public news list" GET "/api/news?lang=ar&pageSize=50" - -
call :check ".items.Where({ $_.slug -eq '%SLUG%' })[0].coverImageUrl.StartsWith('/api/files/')" "True" "Public list - shows the cover"

REM ==================================================================
echo.
echo === ARCHIVED: photos are frozen ===
call :http 200 "Article before archiving" GET "/api/admin/news/%N%" admin.txt -
call :json ".photos[0].id"
set "A1=%VAL%"
call :json ".photos[1].id"
set "A2=%VAL%"
call :json ".photos[2].id"
set "A3=%VAL%"
call :http 200 "Remove photo before archiving, no files left behind" DELETE "%P%/%A3%" admin.txt -
call :http 200 "Remove photo before archiving" DELETE "%P%/%A2%" admin.txt -
call :http 200 "Archive" POST "/api/admin/news/%N%/archive" admin.txt -
call :upload 400 "Archived - adding a photo is refused" admin.txt file "%IMG%" "%P%"
call :http 400 "Archived - removing a photo is refused" DELETE "%P%/%A1%" admin.txt -
call :http 400 "Archived - moving a photo is refused" POST "%P%/%A1%/move?direction=down" admin.txt -
call :http 200 "Republish to clean up" POST "/api/admin/news/%N%/republish" admin.txt -
call :http 200 "Remove the last photo" DELETE "%P%/%A1%" admin.txt -
call :check ".coverImageUrl" "null" "No photos left - no cover"
call :http 200 "Archive the test article again" POST "/api/admin/news/%N%/archive" admin.txt -

REM ==================================================================
echo.
echo === DELETE A DRAFT WITH PHOTOS ===
call :http 201 "Create a draft" POST "/api/admin/news" admin.txt news-ok.json
call :json ".id"
set "D=%VAL%"
call :upload 200 "Draft - add photo 1" admin.txt file "%IMG%" "/api/admin/news/%D%/photos"
call :json ".photos[0].url"
set "D1URL=%VAL%"
call :upload 200 "Draft - add photo 2" admin.txt file "%IMG%" "/api/admin/news/%D%/photos"
call :json ".photos[1].url"
set "D2URL=%VAL%"
call :http 204 "Delete the draft" DELETE "/api/admin/news/%D%" admin.txt -
call :http 404 "Delete draft - photo 1 file is gone" GET "%D1URL%" - -
call :http 404 "Delete draft - photo 2 file is gone" GET "%D2URL%" - -

REM ==================================================================
echo.
echo === LIMIT: at most 50 photos ===
call :http 201 "Create a draft for the limit test" POST "/api/admin/news" admin.txt news-ok.json
call :json ".id"
set "L=%VAL%"
REM 49 placeholder rows straight in the database (uploading 49 real photos would take minutes)
docker exec bshatfine-db psql -U bshatfine_user -d bshatfine -q -c "INSERT INTO \"NewsPhotos\" (\"Id\", \"NewsId\", \"StorageKey\", \"Position\", \"CreatedAt\") SELECT gen_random_uuid(), '%L%', gen_random_uuid()::text, g, now() FROM generate_series(0, 48) g;" >nul
call :upload 200 "Limit - photo 50 is accepted" admin.txt file "%IMG%" "/api/admin/news/%L%/photos"
call :check ".photos.Count" "50" "Limit - article has 50 photos"
call :json ".photos[49].url"
set "L50URL=%VAL%"
call :upload 400 "Limit - photo 51 is refused" admin.txt file "%IMG%" "/api/admin/news/%L%/photos"
call :check ".detail.Contains('50')" "True" "Limit - the message names the limit"
REM remove the placeholder rows (and point the cover back at the real photo), then delete the draft
docker exec bshatfine-db psql -U bshatfine_user -d bshatfine -q -c "DELETE FROM \"NewsPhotos\" WHERE \"NewsId\" = '%L%' AND \"StorageKey\" NOT IN (SELECT \"Id\"::text FROM \"StoredFiles\"); UPDATE \"News\" SET \"CoverImagePath\" = (SELECT \"StorageKey\" FROM \"NewsPhotos\" WHERE \"NewsId\" = '%L%' ORDER BY \"Position\" LIMIT 1) WHERE \"Id\" = '%L%';" >nul
call :http 204 "Limit - delete the draft" DELETE "/api/admin/news/%L%" admin.txt -
call :http 404 "Limit - its photo file is gone" GET "%L50URL%" - -

REM ==================================================================
echo.
echo === AUDIT AND DATABASE ===
call :http 200 "Audit filter - photo added" GET "/api/admin/audit?action=news.photo.added" admin.txt -
call :check ".totalCount -ge 6" "True" "Audit - photo uploads recorded"
call :http 200 "Audit filter - photo removed" GET "/api/admin/audit?action=news.photo.removed" admin.txt -
call :check ".totalCount -ge 4" "True" "Audit - photo removals recorded"
call :http 200 "Audit filter - photo moved" GET "/api/admin/audit?action=news.photo.moved" admin.txt -
call :check ".totalCount -ge 4" "True" "Audit - photo moves recorded"

call :countfiles
if "%FILES%"=="%FILES_BEFORE%" (
  set /a PASS+=1
  echo [PASS] Database - no orphan photos, %FILES% stored files before and after
) else (
  set /a FAIL+=1
  echo [FAIL] Database - orphan photos: %FILES_BEFORE% stored files before, %FILES% after
)

call :http 204 "Logout Admin" POST "/api/auth/logout" admin.txt -
call :http 204 "Logout Editor" POST "/api/auth/logout" editor.txt -

:end
echo.
echo ==================================================
echo   NEWS PHOTOS RESULT: %PASS% passed, %FAIL% failed
echo ==================================================
popd
rmdir /s /q "%WORK%" 2>nul
endlocal
exit /b

REM ==================================================================
REM  Helpers (same as api-tests.cmd)
REM ==================================================================

:http
REM %1 expected  %2 name  %3 method  %4 path  %5 cookie jar or -  %6 json body file or -
set "CODE=000"
set "ARGS=-s -o out.json -D hdr.txt -w %%{http_code} -X %~3"
if not "%~5"=="-" set "ARGS=%ARGS% -b %~5 -c %~5"
if not "%~6"=="-" set "ARGS=%ARGS% -H "Content-Type: application/json" --data-binary @%~6"
for /f "usebackq" %%c in (`curl %ARGS% "%BASE%%~4"`) do set "CODE=%%c"
call :verdict "%~1" "%~2" ""
exit /b

:upload
REM %1 expected  %2 name  %3 cookie jar  %4 form field  %5 file  %6 upload path
set "CODE=000"
for /f "usebackq" %%c in (`curl -s -o out.json -D hdr.txt -w "%%{http_code}" -X POST -b %~3 -c %~3 -F "%~4=@%~5" "%BASE%%~6"`) do set "CODE=%%c"
call :verdict "%~1" "%~2" ""
exit /b

:getver
curl -s -o out.json -b %~2 -c %~2 "%BASE%%~1"
call :json ".version"
set "VER=%VAL%"
exit /b

:verdict
set "OK=0"
if "%CODE%"=="%~1" set "OK=1"
if not "%~3"=="" if "%CODE%"=="%~3" set "OK=1"
if "%OK%"=="1" (
  set /a PASS+=1
  echo [PASS] %~2
) else (
  set /a FAIL+=1
  echo [FAIL] %~2  -- expected %~1, got %CODE%
  if exist out.json type out.json
  echo.
)
exit /b

:json
set "VAL="
for /f "usebackq delims=" %%v in (`powershell -NoProfile -Command "try { $j = Get-Content -Raw out.json | ConvertFrom-Json; $v = $j%~1; if ($null -eq $v) { 'null' } else { $v } } catch { 'invalid' }"`) do set "VAL=%%v"
exit /b

:check
call :json "%~1"
if /i "%VAL%"=="%~2" (
  set /a PASS+=1
  echo [PASS] %~3
) else (
  set /a FAIL+=1
  echo [FAIL] %~3  -- expected %~2, got %VAL%
)
exit /b

:header
findstr /i /c:"%~1" hdr.txt >nul
if errorlevel 1 (set "H=0") else (set "H=1")
if "%H%"=="%~2" (
  set /a PASS+=1
  echo [PASS] %~3
) else (
  set /a FAIL+=1
  echo [FAIL] %~3
)
exit /b

:countfiles
set "FILES=?"
for /f "usebackq" %%n in (`docker exec bshatfine-db psql -U bshatfine_user -d bshatfine -t -A -c "SELECT count(*) FROM \"StoredFiles\";"`) do set "FILES=%%n"
exit /b
