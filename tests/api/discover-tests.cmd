@echo off
setlocal
chcp 65001 >nul

REM ==================================================================
REM  Bshatfine - DISCOVER tests only - DEVELOPMENT ONLY (API on :5246)
REM  Discover header: Admins only, ar/en texts, no Arabic fallback,
REM  lengths, versions, restored at the end.
REM  Village story and at a glance: opening line and story text in both
REM  languages, line breaks kept, empty English = null on /en, limits and
REM  ranges named in the 400 message, every field restored at the end.
REM  Springs: Editors and Admins, create, validation, publish/unpublish,
REM  English fallback, versions, order, photos, 10-photo limit, delete.
REM  Categories: spring, heritage or other on create and update, empty
REM  = spring on create and unchanged on update, unknown refused, public.
REM  One place: the public page of a single published place in both languages;
REM  unpublished, unknown or deleted = 404, unknown language = 400.
REM  Uses ONLY the local test accounts. Never touches the real Admin account.
REM  Run it on its own, not right after api-tests.cmd (login rate limit).
REM  Every test spring has TESTSPRING in its Arabic name; leftovers from
REM  an interrupted run are deleted at the start and at the end.
REM ==================================================================
set "BASE=http://localhost:5246"
set "ADMIN_EMAIL=alaafayyadp1+admintest@gmail.com"
set "ADMIN_PASS=Test-Passphrase-2026-here"
set "EDITOR_EMAIL=alaafayyadp1+editortest@gmail.com"
set "EDITOR_PASS=Editor-Test-Pass-2026"
set "IMG="
set /a PASS=0, FAIL=0
set "Z=00000000-0000-0000-0000-000000000000"
set "HDR_OK=0"
set "HV0=null"

set "WORK=%TEMP%\bsh-discover-tests"
if exist "%WORK%" rmdir /s /q "%WORK%"
mkdir "%WORK%"
pushd "%WORK%"

echo Bshatfine DISCOVER tests - %DATE% %TIME%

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

REM Long texts: 10, 100, 1000, 2000 characters
set "A10=aaaaaaaaaa"
set "A100=%A10%%A10%%A10%%A10%%A10%%A10%%A10%%A10%%A10%%A10%"
set "A1000=%A100%%A100%%A100%%A100%%A100%%A100%%A100%%A100%%A100%%A100%"
set "A2000=%A1000%%A1000%"

REM Arabic texts are sent as \u escapes, so this file stays plain ASCII.
REM Checks compare the response with the same field of the body file.
> login-admin.json  echo {"email":"%ADMIN_EMAIL%","password":"%ADMIN_PASS%"}
> login-editor.json echo {"email":"%EDITOR_EMAIL%","password":"%EDITOR_PASS%"}
> s1.json           echo {"nameAr":"نبع TESTSPRING 1","nameEn":"Spring TESTSPRING 1","descriptionAr":"وصف النبع 1","descriptionEn":"Description 1"}
> s2.json           echo {"nameAr":"نبع TESTSPRING 2","descriptionAr":"وصف النبع 2"}
> s3.json           echo {"nameAr":"نبع TESTSPRING 3","nameEn":"","descriptionAr":"وصف النبع 3","descriptionEn":"  "}
> s-noname.json     echo {"nameEn":"Spring TESTSPRING no name","descriptionAr":"وصف"}
> s-blankname.json  echo {"nameAr":"   ","descriptionAr":"وصف"}
> s-nodesc.json     echo {"nameAr":"نبع TESTSPRING no description"}
> s-longname.json   echo {"nameAr":"TESTSPRING%A100%%A10%%A10%%A10%%A10%a","descriptionAr":"وصف"}
> s-longdesc.json   echo {"nameAr":"نبع TESTSPRING long","descriptionAr":"%A2000%a"}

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

REM leftovers from an interrupted run
call :sweep

REM ==================================================================
echo.
echo === DISCOVER HEADER: public ===
call :http 200 "Public header - Arabic" GET "/api/discover-page?lang=ar" - -
call :check ".PSObject.Properties.Name -contains 'title'" "True" "Public header ar - has title"
call :check ".PSObject.Properties.Name -contains 'intro'" "True" "Public header ar - has intro"
call :http 200 "Public header - English" GET "/api/discover-page?lang=en" - -
call :check ".PSObject.Properties.Name -contains 'title'" "True" "Public header en - has title"
call :check ".PSObject.Properties.Name -contains 'intro'" "True" "Public header en - has intro"
call :http 400 "Public header - unknown language refused" GET "/api/discover-page?lang=xx" - -

REM ==================================================================
echo.
echo === DISCOVER HEADER: Admins only ===
call :http 200 "Admin header - test Admin can read it" GET "/api/admin/discover-page" admin.txt -
if "%CODE%"=="200" set "HDR_OK=1"
copy /y out.json header-before.json >nul
call :json ".version"
set "HV0=%VAL%"
echo   header before the test: version %HV0%
> hdr-put.json echo {"titleAr":"اكتشف بشطفينا TESTHDR","titleEn":"Discover TESTHDR","introAr":"مقدمة TESTHDR","introEn":"Intro TESTHDR","version":%HV0%}

call :http 401 "Admin header GET - not logged in" GET "/api/admin/discover-page" - -
call :http 401 "Admin header PUT - not logged in" PUT "/api/admin/discover-page" - hdr-put.json
call :http 403 "Admin header GET - Editor is refused" GET "/api/admin/discover-page" editor.txt -
call :http 403 "Admin header PUT - Editor is refused" PUT "/api/admin/discover-page" editor.txt hdr-put.json
call :origin 403 "Origin - another website cannot change the header" "https://evil.example" PUT "/api/admin/discover-page" hdr-put.json

REM ==================================================================
echo.
echo === DISCOVER HEADER: save and read back ===
call :http 200 "Admin header PUT - test Admin saves" PUT "/api/admin/discover-page" admin.txt hdr-put.json
call :same ".titleAr" hdr-put.json titleAr "Header save - Arabic title"
call :same ".titleEn" hdr-put.json titleEn "Header save - English title"
call :same ".introAr" hdr-put.json introAr "Header save - Arabic intro"
call :same ".introEn" hdr-put.json introEn "Header save - English intro"
call :check ".version -ne $null" "True" "Header save - has a version"
call :json ".version"
set "HV1=%VAL%"

call :http 200 "Public header ar after save" GET "/api/discover-page?lang=ar" - -
call :same ".title" hdr-put.json titleAr "Public ar - Arabic title"
call :same ".intro" hdr-put.json introAr "Public ar - Arabic intro"
call :http 200 "Public header en after save" GET "/api/discover-page?lang=en" - -
call :same ".title" hdr-put.json titleEn "Public en - English title"
call :same ".intro" hdr-put.json introEn "Public en - English intro"

> hdr-noen.json echo {"titleAr":"اكتشف بشطفينا TESTHDR","titleEn":"","introAr":"مقدمة TESTHDR","introEn":"Intro TESTHDR","version":%HV1%}
call :http 200 "Admin header PUT - empty English title" PUT "/api/admin/discover-page" admin.txt hdr-noen.json
call :check ".titleEn" "null" "Empty English title - saved as null"
call :json ".version"
set "HV2=%VAL%"
call :http 200 "Public header en - empty English title" GET "/api/discover-page?lang=en" - -
call :check ".title" "null" "Public en - title is null, no Arabic fallback"
call :same ".intro" hdr-noen.json introEn "Public en - English intro still shown"
call :http 200 "Public header ar - empty English title" GET "/api/discover-page?lang=ar" - -
call :same ".title" hdr-noen.json titleAr "Public ar - Arabic title unchanged"

REM ==================================================================
echo.
echo === DISCOVER HEADER: lengths and versions ===
> hdr-longtitle.json echo {"titleAr":"%A100%a","titleEn":"t","introAr":"i","introEn":"i","version":%HV2%}
> hdr-longintro.json echo {"titleAr":"t","titleEn":"t","introAr":"i","introEn":"%A1000%a","version":%HV2%}
> hdr-max.json       echo {"titleAr":"%A100%","titleEn":"t","introAr":"%A1000%","introEn":"i","version":%HV2%}
call :http 400 "Header - title of 101 characters refused" PUT "/api/admin/discover-page" admin.txt hdr-longtitle.json
call :check ".detail.Contains('100')" "True" "Long title - the message names the limit"
call :http 400 "Header - intro of 1001 characters refused" PUT "/api/admin/discover-page" admin.txt hdr-longintro.json
call :check ".detail.Contains('1000')" "True" "Long intro - the message names the limit"
> hdr-stale.json echo {"titleAr":"t","titleEn":"t","introAr":"i","introEn":"i","version":%HV1%}
call :http 409 "Header - stale version refused" PUT "/api/admin/discover-page" admin.txt hdr-stale.json
call :check ".status" "409" "Stale header - problem details"
> hdr-nover.json echo {"titleAr":"t","titleEn":"t","introAr":"i","introEn":"i"}
call :http 400 "Header - missing version refused after the first save" PUT "/api/admin/discover-page" admin.txt hdr-nover.json
call :check ".detail.Contains('version')" "True" "Missing version - the message says so"
call :http 200 "Header - exactly 100 and 1000 characters accepted" PUT "/api/admin/discover-page" admin.txt hdr-max.json
call :http 200 "Public header en after the longest save" GET "/api/discover-page?lang=en" - -
call :check ".title" "t" "Longest save - English title saved"

REM ==================================================================
echo.
echo === DISCOVER STORY: save and read back ===
call :http 200 "Public page ar - has the story fields" GET "/api/discover-page?lang=ar" - -
call :check ".PSObject.Properties.Name -contains 'storyQuote' -and $j.PSObject.Properties.Name -contains 'storyText'" "True" "Public ar - has storyQuote and storyText"
call :check ".PSObject.Properties.Name -contains 'altitudeMeters' -and $j.PSObject.Properties.Name -contains 'distanceFromBeirutKm' -and $j.PSObject.Properties.Name -contains 'residents'" "True" "Public ar - has the three figures"
call :getver "/api/admin/discover-page" admin.txt
> story-put.json echo {"titleAr":"t","titleEn":"t","introAr":"i","introEn":"i","storyQuoteAr":"سطر افتتاحي TESTSTORY","storyQuoteEn":"Opening line TESTSTORY","storyTextAr":"نص الحكاية TESTSTORY\nسطر ثان","storyTextEn":"Story text TESTSTORY\nsecond line","altitudeMeters":455,"distanceFromBeirutKm":38,"residents":1200,"version":%VER%}
call :http 401 "Story PUT - not logged in" PUT "/api/admin/discover-page" - story-put.json
call :http 403 "Story PUT - Editor is refused" PUT "/api/admin/discover-page" editor.txt story-put.json
call :http 200 "Story PUT - test Admin saves the story and figures" PUT "/api/admin/discover-page" admin.txt story-put.json
call :same ".storyQuoteAr" story-put.json storyQuoteAr "Story save - Arabic opening line"
call :same ".storyQuoteEn" story-put.json storyQuoteEn "Story save - English opening line"
call :same ".storyTextAr" story-put.json storyTextAr "Story save - Arabic story text with its line break"
call :same ".storyTextEn" story-put.json storyTextEn "Story save - English story text with its line break"
call :check ".altitudeMeters" "455" "Story save - altitude"
call :check ".distanceFromBeirutKm" "38" "Story save - distance from Beirut"
call :check ".residents" "1200" "Story save - residents"
call :same ".titleEn" story-put.json titleEn "Story save - the header fields are saved too"
call :json ".version"
set "SV1=%VAL%"

call :http 200 "Admin GET after the story save" GET "/api/admin/discover-page" admin.txt -
call :same ".storyTextAr" story-put.json storyTextAr "Admin GET - Arabic story text read back"
call :check ".residents" "1200" "Admin GET - residents read back"

call :http 200 "Public page ar after the story save" GET "/api/discover-page?lang=ar" - -
call :same ".storyQuote" story-put.json storyQuoteAr "Public ar - Arabic opening line"
call :same ".storyText" story-put.json storyTextAr "Public ar - Arabic story text"
call :check ".altitudeMeters" "455" "Public ar - altitude"
call :check ".distanceFromBeirutKm" "38" "Public ar - distance from Beirut"
call :check ".residents" "1200" "Public ar - residents"
call :http 200 "Public page en after the story save" GET "/api/discover-page?lang=en" - -
call :same ".storyQuote" story-put.json storyQuoteEn "Public en - English opening line"
call :same ".storyText" story-put.json storyTextEn "Public en - English story text"
call :check ".storyText.Contains([char]10)" "True" "Public en - the line break is kept"
call :check ".altitudeMeters" "455" "Public en - same altitude as in Arabic"

> story-noen.json echo {"titleAr":"t","titleEn":"t","introAr":"i","introEn":"i","storyQuoteAr":"سطر افتتاحي TESTSTORY","storyQuoteEn":"","storyTextAr":"نص الحكاية TESTSTORY","storyTextEn":"   ","altitudeMeters":455,"distanceFromBeirutKm":null,"residents":1200,"version":%SV1%}
call :http 200 "Story PUT - empty English story and no distance" PUT "/api/admin/discover-page" admin.txt story-noen.json
call :check ".storyQuoteEn" "null" "Empty English opening line - saved as null"
call :check ".storyTextEn" "null" "Blank English story text - saved as null"
call :check ".distanceFromBeirutKm" "null" "Empty distance - saved as null"
call :json ".version"
set "SV2=%VAL%"
call :http 200 "Public page en - empty English story" GET "/api/discover-page?lang=en" - -
call :check ".storyQuote" "null" "Public en - opening line is null, no Arabic fallback"
call :check ".storyText" "null" "Public en - story text is null, no Arabic fallback"
call :check ".distanceFromBeirutKm" "null" "Public en - distance is null"
call :check ".altitudeMeters" "455" "Public en - altitude still shown"
call :http 200 "Public page ar - Arabic story unchanged" GET "/api/discover-page?lang=ar" - -
call :same ".storyQuote" story-noen.json storyQuoteAr "Public ar - Arabic opening line still shown"
call :same ".storyText" story-noen.json storyTextAr "Public ar - Arabic story text still shown"

REM ==================================================================
echo.
echo === DISCOVER STORY: limits and ranges ===
> story-longquote.json echo {"titleAr":"t","titleEn":"t","introAr":"i","introEn":"i","storyQuoteAr":"q","storyQuoteEn":"%A100%%A100%a","storyTextAr":"s","storyTextEn":"s","altitudeMeters":1,"distanceFromBeirutKm":1,"residents":1,"version":%SV2%}
> story-longtext.json  echo {"titleAr":"t","titleEn":"t","introAr":"i","introEn":"i","storyQuoteAr":"q","storyQuoteEn":"q","storyTextAr":"%A2000%a","storyTextEn":"s","altitudeMeters":1,"distanceFromBeirutKm":1,"residents":1,"version":%SV2%}
> story-altitude.json  echo {"titleAr":"t","titleEn":"t","introAr":"i","introEn":"i","storyQuoteAr":"q","storyQuoteEn":"q","storyTextAr":"s","storyTextEn":"s","altitudeMeters":3001,"distanceFromBeirutKm":1,"residents":1,"version":%SV2%}
> story-distance.json  echo {"titleAr":"t","titleEn":"t","introAr":"i","introEn":"i","storyQuoteAr":"q","storyQuoteEn":"q","storyTextAr":"s","storyTextEn":"s","altitudeMeters":1,"distanceFromBeirutKm":-1,"residents":1,"version":%SV2%}
> story-residents.json echo {"titleAr":"t","titleEn":"t","introAr":"i","introEn":"i","storyQuoteAr":"q","storyQuoteEn":"q","storyTextAr":"s","storyTextEn":"s","altitudeMeters":1,"distanceFromBeirutKm":1,"residents":1000001,"version":%SV2%}
> story-max.json       echo {"titleAr":"t","titleEn":"t","introAr":"i","introEn":"i","storyQuoteAr":"%A100%%A100%","storyQuoteEn":"q","storyTextAr":"s","storyTextEn":"%A2000%","altitudeMeters":3000,"distanceFromBeirutKm":0,"residents":1000000,"version":%SV2%}
call :http 400 "Story - opening line of 201 characters refused" PUT "/api/admin/discover-page" admin.txt story-longquote.json
call :check ".detail.Contains('opening line') -and $j.detail.Contains('200')" "True" "Long opening line - the message names the field and the limit"
call :http 400 "Story - story text of 2001 characters refused" PUT "/api/admin/discover-page" admin.txt story-longtext.json
call :check ".detail.Contains('story text') -and $j.detail.Contains('2000')" "True" "Long story text - the message names the field and the limit"
call :http 400 "Story - altitude 3001 refused" PUT "/api/admin/discover-page" admin.txt story-altitude.json
call :check ".detail.Contains('altitude')" "True" "Altitude 3001 - the message names the altitude"
call :http 400 "Story - distance -1 refused" PUT "/api/admin/discover-page" admin.txt story-distance.json
call :check ".detail.Contains('distance from Beirut')" "True" "Distance -1 - the message names the distance"
call :http 400 "Story - residents 1000001 refused" PUT "/api/admin/discover-page" admin.txt story-residents.json
call :check ".detail.Contains('residents')" "True" "Residents 1000001 - the message names the residents"
call :http 200 "Admin GET after the refused story saves" GET "/api/admin/discover-page" admin.txt -
call :check ".version" "%SV2%" "Refused story saves - nothing was saved"
call :same ".storyQuoteAr" story-noen.json storyQuoteAr "Refused story saves - the story is unchanged"
call :http 200 "Story - exactly 200 and 2000 characters and the range ends accepted" PUT "/api/admin/discover-page" admin.txt story-max.json
call :check ".altitudeMeters" "3000" "Range ends - altitude 3000 saved"
call :check ".distanceFromBeirutKm" "0" "Range ends - distance 0 saved"
call :check ".residents" "1000000" "Range ends - residents 1000000 saved"
call :check ".storyTextEn.Length" "2000" "Range ends - story text of 2000 characters saved"

REM ==================================================================
echo.
echo === SPRINGS: who can see the admin list ===
call :http 401 "Admin springs - not logged in" GET "/api/admin/springs" - -
call :http 200 "Admin springs - Editor is allowed" GET "/api/admin/springs" editor.txt -
call :http 200 "Admin springs - Admin is allowed" GET "/api/admin/springs" admin.txt -
call :http 401 "Create spring - not logged in" POST "/api/admin/springs" - s1.json
call :origin 403 "Origin - another website cannot create a spring" "https://evil.example" POST "/api/admin/springs" s1.json
call :http 200 "Public springs - anyone" GET "/api/springs?lang=ar" - -
call :http 400 "Public springs - unknown language refused" GET "/api/springs?lang=xx" - -

REM ==================================================================
echo.
echo === SPRINGS: create ===
call :http 201 "Create spring 1 - Editor is allowed" POST "/api/admin/springs" editor.txt s1.json
call :json ".id"
set "S1=%VAL%"
call :check ".isPublished" "False" "Spring 1 - starts unpublished"
call :check ".photos.Count" "0" "Spring 1 - no photos"
call :same ".nameAr" s1.json nameAr "Spring 1 - Arabic name saved"
call :same ".descriptionAr" s1.json descriptionAr "Spring 1 - Arabic description saved"
call :same ".nameEn" s1.json nameEn "Spring 1 - English name saved"
call :header "Location: /api/admin/springs/%S1%" 1 "Spring 1 - Location header"

call :http 201 "Create spring 2 - no English" POST "/api/admin/springs" admin.txt s2.json
call :json ".id"
set "S2=%VAL%"
call :check ".nameEn" "null" "Spring 2 - English name is null"
call :http 201 "Create spring 3 - blank English" POST "/api/admin/springs" admin.txt s3.json
call :json ".id"
set "S3=%VAL%"
call :check ".nameEn" "null" "Spring 3 - empty English name stored as null"
call :check ".descriptionEn" "null" "Spring 3 - blank English description stored as null"

call :http 200 "Admin list after creating 3 springs" GET "/api/admin/springs" admin.txt -
call :check "[-1].id" "%S3%" "Create - the newest spring is last in the order"
call :check ".id.IndexOf('%S1%') -lt $j.id.IndexOf('%S2%') -and $j.id.IndexOf('%S2%') -lt $j.id.IndexOf('%S3%')" "True" "Create - springs 1, 2, 3 in creation order"
call :check "[-1].displayOrder -gt $j[-2].displayOrder" "True" "Create - display order grows"
call :http 200 "Admin GET one spring" GET "/api/admin/springs/%S1%" editor.txt -
call :check ".id" "%S1%" "Admin GET one - right spring"
call :http 404 "Admin GET one - unknown spring" GET "/api/admin/springs/%Z%" admin.txt -

call :http 400 "Create - missing Arabic name refused" POST "/api/admin/springs" admin.txt s-noname.json
call :check ".detail.Contains('Arabic name')" "True" "Missing name - the message says so"
call :http 400 "Create - blank Arabic name refused" POST "/api/admin/springs" admin.txt s-blankname.json
call :http 400 "Create - missing Arabic description refused" POST "/api/admin/springs" admin.txt s-nodesc.json
call :check ".detail.Contains('Arabic description')" "True" "Missing description - the message says so"
call :http 400 "Create - name of 151 characters refused" POST "/api/admin/springs" admin.txt s-longname.json
call :check ".detail.Contains('150')" "True" "Long name - the message names the limit"
call :http 400 "Create - description of 2001 characters refused" POST "/api/admin/springs" admin.txt s-longdesc.json
call :check ".detail.Contains('2000')" "True" "Long description - the message names the limit"
call :http 200 "Admin list after refused creates" GET "/api/admin/springs" admin.txt -
call :check " | Where-Object { $_.nameAr -like '*TESTSPRING*' } | Measure-Object | Select-Object -ExpandProperty Count" "3" "Refused creates - still 3 test springs"

REM ==================================================================
echo.
echo === SPRINGS: publish and unpublish ===
call :http 200 "Public list before publishing" GET "/api/springs?lang=ar" - -
call :has "%S1%" 0 "Unpublished spring 1 is not public"
call :has "%S2%" 0 "Unpublished spring 2 is not public"
call :http 401 "Publish - not logged in" POST "/api/admin/springs/%S1%/publish" - -
call :http 404 "Publish - unknown spring" POST "/api/admin/springs/%Z%/publish" admin.txt -
call :http 200 "Publish spring 1" POST "/api/admin/springs/%S1%/publish" admin.txt -
call :check ".isPublished" "True" "Publish - spring 1 is published"
call :http 200 "Public list after publishing" GET "/api/springs?lang=ar" - -
call :has "%S1%" 1 "Published spring 1 is public"
call :has "%S2%" 0 "Spring 2 still not public"
call :http 200 "Unpublish spring 1 - Editor is allowed" POST "/api/admin/springs/%S1%/unpublish" editor.txt -
call :check ".isPublished" "False" "Unpublish - spring 1 is hidden"
call :http 200 "Public list after unpublishing" GET "/api/springs?lang=ar" - -
call :has "%S1%" 0 "Unpublished spring 1 is gone again"
call :http 200 "Publish spring 1 again" POST "/api/admin/springs/%S1%/publish" editor.txt -
call :http 200 "Publish spring 2" POST "/api/admin/springs/%S2%/publish" admin.txt -
call :http 200 "Publish spring 3" POST "/api/admin/springs/%S3%/publish" admin.txt -

REM ==================================================================
echo.
echo === SPRINGS: languages ===
call :http 200 "Public list - Arabic" GET "/api/springs?lang=ar" - -
call :samepub "%S1%" name s1.json nameAr "Public ar - spring 1 Arabic name"
call :samepub "%S1%" description s1.json descriptionAr "Public ar - spring 1 Arabic description"
call :http 200 "Public list - English" GET "/api/springs?lang=en" - -
call :samepub "%S1%" name s1.json nameEn "Public en - spring 1 English name"
call :samepub "%S1%" description s1.json descriptionEn "Public en - spring 1 English description"
call :samepub "%S2%" name s2.json nameAr "Public en - spring 2 falls back to the Arabic name"
call :samepub "%S2%" description s2.json descriptionAr "Public en - spring 2 falls back to the Arabic description"
call :samepub "%S3%" name s3.json nameAr "Public en - spring 3, blank English, falls back to Arabic"
call :samepub "%S3%" description s3.json descriptionAr "Public en - spring 3 description falls back to Arabic"

REM ==================================================================
echo.
echo === SPRINGS: update and versions ===
call :getver "/api/admin/springs/%S2%" admin.txt
set "S2VER=%VER%"
> s2-update.json echo {"nameAr":"نبع TESTSPRING 2 معدل","nameEn":"Spring TESTSPRING 2 EN","descriptionAr":"وصف النبع 2","descriptionEn":"Description 2 EN","version":%S2VER%}
> s2-nover.json  echo {"nameAr":"نبع TESTSPRING 2","descriptionAr":"وصف النبع 2"}
call :http 401 "Update - not logged in" PUT "/api/admin/springs/%S2%" - s2-update.json
call :http 200 "Update spring 2 with the current version - Editor" PUT "/api/admin/springs/%S2%" editor.txt s2-update.json
call :same ".nameAr" s2-update.json nameAr "Update - Arabic name changed"
call :check ".nameEn" "Spring TESTSPRING 2 EN" "Update - English name added"
call :check ".isPublished" "True" "Update - still published"
call :check ".version -ne %S2VER%" "True" "Update - the version changes"
call :http 409 "Update spring 2 - stale version refused" PUT "/api/admin/springs/%S2%" admin.txt s2-update.json
call :http 400 "Update spring 2 - missing version refused" PUT "/api/admin/springs/%S2%" admin.txt s2-nover.json
call :check ".detail.Contains('version')" "True" "Missing version - the message says so"
call :http 404 "Update - unknown spring" PUT "/api/admin/springs/%Z%" admin.txt s2-update.json
call :http 200 "Admin GET spring 2 after refused updates" GET "/api/admin/springs/%S2%" admin.txt -
call :check ".nameEn" "Spring TESTSPRING 2 EN" "Refused updates - spring 2 keeps the saved texts"
call :http 200 "Public list - English after update" GET "/api/springs?lang=en" - -
call :samepub "%S2%" name s2-update.json nameEn "Public en - spring 2 now shows the English name"

REM ==================================================================
echo.
echo === SPRINGS: categories ===
> sc-heritage.json echo {"nameAr":"موقع TESTSPRING heritage","nameEn":"Site TESTSPRING heritage","descriptionAr":"وصف التراث","category":"heritage"}
> sc-other.json    echo {"nameAr":"موقع TESTSPRING other","descriptionAr":"وصف موقع آخر","category":"other"}
> sc-upper.json    echo {"nameAr":"موقع TESTSPRING upper","descriptionAr":"وصف","category":" Heritage "}
> sc-bad.json      echo {"nameAr":"موقع TESTSPRING bad","descriptionAr":"وصف","category":"museum"}
call :http 201 "Category - create with category heritage" POST "/api/admin/springs" editor.txt sc-heritage.json
call :json ".id"
set "SH=%VAL%"
call :check ".category" "heritage" "Category - heritage saved"
call :http 201 "Category - create with category other" POST "/api/admin/springs" admin.txt sc-other.json
call :json ".id"
set "SO=%VAL%"
call :check ".category" "other" "Category - other saved"
call :http 200 "Category - admin GET spring 1 created without a category" GET "/api/admin/springs/%S1%" admin.txt -
call :check ".category" "spring" "Category - no category given gives spring"
call :http 201 "Category - create with category in capitals and spaces" POST "/api/admin/springs" admin.txt sc-upper.json
call :json ".id"
set "SU=%VAL%"
call :check ".category" "heritage" "Category - capitals and spaces saved as heritage"
call :http 400 "Category - create with unknown category refused" POST "/api/admin/springs" admin.txt sc-bad.json
call :check ".detail" "The category must be spring, heritage or other." "Category - unknown category message"
call :http 200 "Category - admin list after creates" GET "/api/admin/springs" admin.txt -
call :check " | Where-Object { $_.nameAr -like '*TESTSPRING bad*' } | Measure-Object | Select-Object -ExpandProperty Count" "0" "Category - refused create saved nothing"
call :check " | Where-Object { -not $_.category } | Measure-Object | Select-Object -ExpandProperty Count" "0" "Category - every admin list item has a category"

call :getver "/api/admin/springs/%SH%" admin.txt
> sc-keep.json echo {"nameAr":"موقع TESTSPRING heritage 2","nameEn":"Site TESTSPRING heritage","descriptionAr":"وصف التراث","category":"","version":%VER%}
call :http 200 "Category - update with empty category" PUT "/api/admin/springs/%SH%" admin.txt sc-keep.json
call :check ".category" "heritage" "Category - empty category on update keeps heritage"
call :same ".nameAr" sc-keep.json nameAr "Category - the rest of the update is saved"
call :json ".version"
> sc-nocat.json echo {"nameAr":"موقع TESTSPRING heritage 3","descriptionAr":"وصف التراث","version":%VAL%}
call :http 200 "Category - update without a category field" PUT "/api/admin/springs/%SH%" editor.txt sc-nocat.json
call :check ".category" "heritage" "Category - missing category on update keeps heritage"
call :json ".version"
> sc-badupd.json echo {"nameAr":"موقع TESTSPRING heritage 3","descriptionAr":"وصف التراث","category":"museum","version":%VAL%}
call :http 400 "Category - update with unknown category refused" PUT "/api/admin/springs/%SH%" admin.txt sc-badupd.json
call :check ".detail" "The category must be spring, heritage or other." "Category - unknown category message on update"
call :getver "/api/admin/springs/%SH%" admin.txt
> sc-move.json echo {"nameAr":"موقع TESTSPRING heritage 3","descriptionAr":"وصف التراث","category":"other","version":%VER%}
call :http 200 "Category - update to another category" PUT "/api/admin/springs/%SH%" admin.txt sc-move.json
call :check ".category" "other" "Category - changed from heritage to other"
call :getver "/api/admin/springs/%SO%" admin.txt
> sc-tospring.json echo {"nameAr":"موقع TESTSPRING other","descriptionAr":"وصف موقع آخر","category":"spring","version":%VER%}
call :http 200 "Category - update other to spring" PUT "/api/admin/springs/%SO%" editor.txt sc-tospring.json
call :check ".category" "spring" "Category - changed from other to spring"
call :http 200 "Category - admin GET after refused update" GET "/api/admin/springs/%SH%" admin.txt -
call :check ".category" "other" "Category - refused update left the category alone"

call :http 200 "Category - publish the heritage-then-other place" POST "/api/admin/springs/%SH%/publish" admin.txt -
call :check ".category" "other" "Category - publish answer has the category"
call :http 200 "Category - publish the capitals place" POST "/api/admin/springs/%SU%/publish" admin.txt -
call :http 200 "Category - public list Arabic" GET "/api/springs?lang=ar" - -
call :check ".Where({ $_.id -eq '%SH%' })[0].category" "other" "Category - public item has category other"
call :check ".Where({ $_.id -eq '%SU%' })[0].category" "heritage" "Category - public item has category heritage"
call :check ".Where({ $_.id -eq '%S1%' })[0].category" "spring" "Category - public item has category spring"
call :check " | Where-Object { -not $_.category } | Measure-Object | Select-Object -ExpandProperty Count" "0" "Category - every public item has a category"
call :has "%SO%" 0 "Category - unpublished place is not public"
call :http 200 "Category - public list English" GET "/api/springs?lang=en" - -
call :check ".Where({ $_.id -eq '%SU%' })[0].category" "heritage" "Category - English list has the same category"
call :http 204 "Category - delete the heritage-then-other place" DELETE "/api/admin/springs/%SH%" admin.txt -
call :http 204 "Category - delete the other-then-spring place" DELETE "/api/admin/springs/%SO%" admin.txt -
call :http 204 "Category - delete the capitals place" DELETE "/api/admin/springs/%SU%" editor.txt -

REM ==================================================================
echo.
echo === SPRINGS: order ===
call :http 200 "Admin list before moving" GET "/api/admin/springs" admin.txt -
call :json ".id.IndexOf('%S1%')"
set "FIRSTIDX=%VAL%"
call :http 200 "Move spring 3 up" POST "/api/admin/springs/%S3%/move?direction=up" admin.txt -
call :http 200 "Admin list after one move" GET "/api/admin/springs" admin.txt -
call :check ".id.IndexOf('%S3%') -lt $j.id.IndexOf('%S2%')" "True" "Move up once - spring 3 is above spring 2"
call :check ".id.IndexOf('%S1%') -lt $j.id.IndexOf('%S3%')" "True" "Move up once - spring 1 still above spring 3"
call :http 200 "Move spring 3 up again" POST "/api/admin/springs/%S3%/move?direction=up" editor.txt -
call :http 200 "Admin list after two moves" GET "/api/admin/springs" admin.txt -
call :check ".id.IndexOf('%S3%')" "%FIRSTIDX%" "Move up twice - spring 3 takes the first place"
call :check ".id.IndexOf('%S3%') -lt $j.id.IndexOf('%S1%') -and $j.id.IndexOf('%S1%') -lt $j.id.IndexOf('%S2%')" "True" "Move up twice - spring 3 is first of the test springs"
call :check ".id.IndexOf('%S1%') -lt $j.id.IndexOf('%S2%')" "True" "Move up twice - then spring 1, then spring 2"
call :check "[0].displayOrder -lt $j[1].displayOrder" "True" "Move up twice - display orders differ"
call :json "[0].id"
set "FIRST=%VAL%"
call :json ".id -join ','"
set "ORDER=%VAL%"
call :http 200 "Move the first spring up - nothing changes" POST "/api/admin/springs/%FIRST%/move?direction=up" admin.txt -
call :http 200 "Admin list after moving the first up" GET "/api/admin/springs" admin.txt -
call :check "[0].id" "%FIRST%" "Move first up - still first"
call :check ".id -join ','" "%ORDER%" "Move first up - order unchanged"
call :http 200 "Public list after moving" GET "/api/springs?lang=ar" - -
call :check ".id.IndexOf('%S3%') -lt $j.id.IndexOf('%S1%') -and $j.id.IndexOf('%S1%') -lt $j.id.IndexOf('%S2%')" "True" "Public list - follows the new order"
call :http 400 "Move - unknown direction refused" POST "/api/admin/springs/%S3%/move?direction=sideways" admin.txt -
call :http 400 "Move - missing direction refused" POST "/api/admin/springs/%S3%/move" admin.txt -
call :http 404 "Move - unknown spring" POST "/api/admin/springs/%Z%/move?direction=up" admin.txt -
call :http 401 "Move - not logged in" POST "/api/admin/springs/%S3%/move?direction=up" - -

REM ==================================================================
echo.
echo === SPRING PHOTOS: add ===
set "SP=/api/admin/springs/%S1%/photos"
call :upload 401 "Add photo - not logged in" none.txt file "%IMG%" "%SP%"
call :upload 404 "Add photo - unknown spring" admin.txt file "%IMG%" "/api/admin/springs/%Z%/photos"
call :upload 200 "Add photo 1" admin.txt file "%IMG%" "%SP%"
call :check ".photos.Count" "1" "Photo 1 - spring has 1 photo"
call :json ".photos[0].id"
set "P1=%VAL%"
call :json ".photos[0].url"
set "P1URL=%VAL%"
call :check ".photos[0].url.StartsWith('/api/files/')" "True" "Photo 1 - URL points to the file endpoint"
call :http 200 "Photo 1 file - public download" GET "%P1URL%" - -
call :header "image/webp" 1 "Photo 1 file - converted to WebP"
call :http 200 "Photo 1 file - small size" GET "%P1URL%?size=small" - -

call :upload 200 "Add photo 2 - Editor is allowed" editor.txt file "%IMG%" "%SP%"
call :check ".photos.Count" "2" "Photo 2 - spring has 2 photos"
call :json ".photos[1].id"
set "P2=%VAL%"
call :json ".photos[1].url"
set "P2URL=%VAL%"
call :check ".photos[0].id" "%P1%" "Photo 2 - added at the end"
call :upload 400 "Add photo - fake image refused" admin.txt file fake.jpg "%SP%"
call :upload 400 "Add photo - wrong form field name" admin.txt other "%IMG%" "%SP%"
call :http 200 "Spring 1 after refused uploads" GET "/api/admin/springs/%S1%" admin.txt -
call :check ".photos.Count" "2" "Refused uploads - still 2 photos"

REM ==================================================================
echo.
echo === SPRING PHOTOS: order ===
call :http 200 "Move photo 2 up" POST "%SP%/%P2%/move?direction=up" admin.txt -
call :check ".photos[0].id" "%P2%" "Move photo up - photo 2 is first"
call :check ".photos[1].id" "%P1%" "Move photo up - photo 1 is second"
call :http 200 "Move the first photo up - nothing changes" POST "%SP%/%P2%/move?direction=up" admin.txt -
call :check ".photos[0].id" "%P2%" "Move first photo up - still first"
call :http 400 "Move photo - unknown direction refused" POST "%SP%/%P2%/move?direction=sideways" admin.txt -
call :http 404 "Move photo - unknown photo" POST "%SP%/%Z%/move?direction=up" admin.txt -
call :http 401 "Move photo - not logged in" POST "%SP%/%P2%/move?direction=up" - -
call :http 200 "Public list with photos" GET "/api/springs?lang=ar" - -
call :check ".Where({ $_.id -eq '%S1%' })[0].photos.Count" "2" "Public - spring 1 has 2 photos"
call :check ".Where({ $_.id -eq '%S1%' })[0].photos[0].url" "%P2URL%" "Public - photos in the new order"

REM ==================================================================
echo.
echo === SPRINGS: one published place ===
call :http 200 "One place - Arabic" GET "/api/springs/%S1%?lang=ar" - -
call :check ".id" "%S1%" "One place ar - right place"
call :same ".name" s1.json nameAr "One place ar - Arabic name"
call :same ".description" s1.json descriptionAr "One place ar - Arabic description"
call :check ".category" "spring" "One place ar - category"
call :check ".photos.Count" "2" "One place ar - 2 photos"
call :check ".photos[0].url" "%P2URL%" "One place ar - first photo in order"
call :check ".photos[1].url" "%P1URL%" "One place ar - second photo in order"
call :http 200 "One place - English" GET "/api/springs/%S1%?lang=en" - -
call :same ".name" s1.json nameEn "One place en - English name"
call :same ".description" s1.json descriptionEn "One place en - English description"
call :check ".photos.Count" "2" "One place en - 2 photos"
call :check ".photos[0].url" "%P2URL%" "One place en - same first photo"
call :check ".photos[1].url" "%P1URL%" "One place en - same second photo"
call :http 200 "One place - English page of a place without English" GET "/api/springs/%S3%?lang=en" - -
call :same ".name" s3.json nameAr "One place en - falls back to the Arabic name"
call :http 404 "One place - unknown id gives 404" GET "/api/springs/%Z%?lang=ar" - -
call :http 400 "One place - unknown language refused" GET "/api/springs/%S1%?lang=xx" - -
call :http 200 "One place - unpublish it" POST "/api/admin/springs/%S1%/unpublish" admin.txt -
call :http 404 "One place - unpublished gives 404 in Arabic" GET "/api/springs/%S1%?lang=ar" - -
call :http 404 "One place - unpublished gives 404 in English" GET "/api/springs/%S1%?lang=en" - -
call :http 404 "One place - unpublished gives 404 to a logged-in Admin too" GET "/api/springs/%S1%?lang=ar" admin.txt -
call :http 200 "One place - publish it again" POST "/api/admin/springs/%S1%/publish" admin.txt -
call :http 200 "One place - public again" GET "/api/springs/%S1%?lang=ar" - -

REM ==================================================================
echo.
echo === SPRING PHOTOS: remove ===
call :http 401 "Remove photo - not logged in" DELETE "%SP%/%P2%" - -
call :http 200 "Remove photo 2" DELETE "%SP%/%P2%" editor.txt -
call :check ".photos.Count" "1" "Remove - 1 photo left"
call :check ".photos[0].id" "%P1%" "Remove - photo 1 is first again"
call :http 404 "Remove - the removed file is deleted" GET "%P2URL%" - -
call :http 404 "Remove - twice gives 404" DELETE "%SP%/%P2%" admin.txt -
call :http 404 "Remove - unknown spring" DELETE "/api/admin/springs/%Z%/photos/%P1%" admin.txt -

REM ==================================================================
echo.
echo === SPRING PHOTOS: at most 10 ===
REM 8 placeholder rows straight in the database: 1 real + 8 = 9
docker exec bshatfine-db psql -U bshatfine_user -d bshatfine -q -c "INSERT INTO \"SpringPhotos\" (\"Id\", \"SpringId\", \"StorageKey\", \"Position\", \"CreatedAt\") SELECT gen_random_uuid(), '%S1%', gen_random_uuid()::text, g, now() FROM generate_series(1, 8) g;" >nul
call :upload 200 "Limit - photo 10 is accepted" admin.txt file "%IMG%" "%SP%"
call :check ".photos.Count" "10" "Limit - spring has 10 photos"
call :json ".photos[9].url"
set "P10URL=%VAL%"
call :upload 400 "Limit - photo 11 is refused" admin.txt file "%IMG%" "%SP%"
call :check ".detail.Contains('10')" "True" "Limit - the message names the limit"
REM remove the placeholder rows
docker exec bshatfine-db psql -U bshatfine_user -d bshatfine -q -c "DELETE FROM \"SpringPhotos\" WHERE \"SpringId\" = '%S1%' AND \"StorageKey\" NOT IN (SELECT \"Id\"::text FROM \"StoredFiles\");" >nul
call :http 200 "Spring 1 after removing the placeholders" GET "/api/admin/springs/%S1%" admin.txt -
call :check ".photos.Count" "2" "Limit - 2 real photos left"

REM ==================================================================
echo.
echo === SPRINGS: delete ===
call :http 401 "Delete - not logged in" DELETE "/api/admin/springs/%S1%" - -
call :http 204 "Delete spring 1 with photos" DELETE "/api/admin/springs/%S1%" admin.txt -
call :http 404 "Delete - spring 1 photo 1 file is gone" GET "%P1URL%" - -
call :http 404 "Delete - spring 1 photo 10 file is gone" GET "%P10URL%" - -
call :http 404 "Delete - twice gives 404" DELETE "/api/admin/springs/%S1%" admin.txt -
call :http 404 "Delete - admin GET gives 404" GET "/api/admin/springs/%S1%" admin.txt -
call :http 200 "Admin list after delete" GET "/api/admin/springs" admin.txt -
call :has "%S1%" 0 "Delete - spring 1 gone from the admin list"
call :http 200 "Public list after delete" GET "/api/springs?lang=ar" - -
call :has "%S1%" 0 "Delete - spring 1 gone from the public list"
call :http 404 "One place - deleted gives 404" GET "/api/springs/%S1%?lang=ar" - -
call :http 204 "Delete spring 2 - Editor is allowed" DELETE "/api/admin/springs/%S2%" editor.txt -
call :http 204 "Delete spring 3" DELETE "/api/admin/springs/%S3%" admin.txt -

REM ==================================================================
echo.
echo === CLEANUP ===
call :sweep
call :http 200 "Admin list after cleanup" GET "/api/admin/springs" admin.txt -
call :check " | Where-Object { $_.nameAr -like '*TESTSPRING*' } | Measure-Object | Select-Object -ExpandProperty Count" "0" "Cleanup - no test springs left"

call :restoreheader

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
echo   DISCOVER RESULT: %PASS% passed, %FAIL% failed
echo ==================================================
popd
rmdir /s /q "%WORK%" 2>nul
endlocal
exit /b

REM ==================================================================
REM  Cleanup helpers
REM ==================================================================

:sweep
REM deletes every spring with TESTSPRING in its Arabic name, without counting checks
curl -s -o sweep.json -b admin.txt -c admin.txt "%BASE%/api/admin/springs"
for /f "usebackq delims=" %%i in (`powershell -NoProfile -Command "try { Get-Content -Raw -Encoding UTF8 sweep.json | ConvertFrom-Json | ForEach-Object { $_ } | Where-Object { $_.nameAr -like '*TESTSPRING*' } | ForEach-Object { $_.id } } catch { }"`) do (
  echo   cleanup: deleting test spring %%i
  curl -s -o nul -X DELETE -b admin.txt -c admin.txt "%BASE%/api/admin/springs/%%i"
)
exit /b

:restoreheader
REM puts the Discover header back exactly as it was before the test
if not "%HDR_OK%"=="1" (
  echo   header not restored: it could not be read before the test
  exit /b
)
call :getver "/api/admin/discover-page" admin.txt
set "VPS=%VER%"
if "%VER%"=="null" set "VPS=$null"
REM every field: saving replaces them all
powershell -NoProfile -Command "$b = Get-Content -Raw -Encoding UTF8 header-before.json | ConvertFrom-Json; $o = [ordered]@{ titleAr = $b.titleAr; titleEn = $b.titleEn; introAr = $b.introAr; introEn = $b.introEn; storyQuoteAr = $b.storyQuoteAr; storyQuoteEn = $b.storyQuoteEn; storyTextAr = $b.storyTextAr; storyTextEn = $b.storyTextEn; altitudeMeters = $b.altitudeMeters; distanceFromBeirutKm = $b.distanceFromBeirutKm; residents = $b.residents; version = %VPS% }; [IO.File]::WriteAllText((Join-Path (Get-Location) 'header-restore.json'), ($o | ConvertTo-Json -Compress))"
call :http 200 "Restore the Discover header" PUT "/api/admin/discover-page" admin.txt header-restore.json
call :same ".titleAr" header-before.json titleAr "Restore - Arabic title as before"
call :same ".titleEn" header-before.json titleEn "Restore - English title as before"
call :same ".introAr" header-before.json introAr "Restore - Arabic intro as before"
call :same ".introEn" header-before.json introEn "Restore - English intro as before"
call :same ".storyQuoteAr" header-before.json storyQuoteAr "Restore - Arabic opening line as before"
call :same ".storyQuoteEn" header-before.json storyQuoteEn "Restore - English opening line as before"
call :same ".storyTextAr" header-before.json storyTextAr "Restore - Arabic story text as before"
call :same ".storyTextEn" header-before.json storyTextEn "Restore - English story text as before"
call :same ".altitudeMeters" header-before.json altitudeMeters "Restore - altitude as before"
call :same ".distanceFromBeirutKm" header-before.json distanceFromBeirutKm "Restore - distance from Beirut as before"
call :same ".residents" header-before.json residents "Restore - residents as before"
if not "%HV0%"=="null" exit /b
REM before the test the header had never been saved: remove the row again
docker exec bshatfine-db psql -U bshatfine_user -d bshatfine -q -c "DELETE FROM \"DiscoverPage\" WHERE \"Id\" = 1;" >nul
call :http 200 "Admin header after restore" GET "/api/admin/discover-page" admin.txt -
call :check ".version" "null" "Restore - header is unsaved again, as before the test"
exit /b

REM ==================================================================
REM  Helpers (same as news-photos-tests.cmd, plus :same, :samepub, :has,
REM  :origin, and :json reads out.json as UTF-8 for the Arabic texts)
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

:origin
REM %1 expected  %2 name  %3 Origin header  %4 method  %5 path  %6 json body file or -   (always as the test Admin)
set "CODE=000"
if "%~6"=="-" (
  for /f "usebackq" %%c in (`curl -s -o out.json -D hdr.txt -w "%%{http_code}" -X %~4 -b admin.txt -c admin.txt -H "Origin: %~3" "%BASE%%~5"`) do set "CODE=%%c"
) else (
  for /f "usebackq" %%c in (`curl -s -o out.json -D hdr.txt -w "%%{http_code}" -X %~4 -b admin.txt -c admin.txt -H "Origin: %~3" -H "Content-Type: application/json" --data-binary @%~6 "%BASE%%~5"`) do set "CODE=%%c"
)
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
for /f "usebackq delims=" %%v in (`powershell -NoProfile -Command "try { $j = Get-Content -Raw -Encoding UTF8 out.json | ConvertFrom-Json; $v = $j%~1; if ($null -eq $v) { 'null' } else { $v } } catch { 'invalid' }"`) do set "VAL=%%v"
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

:same
REM %1 expression on out.json  %2 body file  %3 field of the body file  %4 name   (equal, compared inside PowerShell)
call :check "%~1 -eq (Get-Content -Raw -Encoding UTF8 %~2 | ConvertFrom-Json).%~3" "True" "%~4"
exit /b

:samepub
REM %1 spring id  %2 field of that spring in the list in out.json  %3 body file  %4 field of the body file  %5 name
call :same ".Where({ $_.id -eq '%~1' })[0].%~2" "%~3" "%~4" "%~5"
exit /b

:has
REM %1 spring id  %2 how many times it should be in the list in out.json  %3 name
call :check " | Where-Object { $_.id -eq '%~1' } | Measure-Object | Select-Object -ExpandProperty Count" "%~2" "%~3"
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
