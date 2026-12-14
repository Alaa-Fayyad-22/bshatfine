@echo off
setlocal
chcp 65001 >nul

REM ==================================================================
REM  Bshatfine - MUNICIPAL HISTORY / COUNCIL TERMS tests
REM  DEVELOPMENT ONLY - API on :5246
REM  Access: anonymous 401, Editor and Admin 200, start-new-term Admins only.
REM  Create and read in both languages, English falls back to Arabic.
REM  Every limit and year rule, versions 409 and missing version 400.
REM  Whole-list replace: removed items go, the order is the list order.
REM  Publish and unpublish, public order, one open council only, an open
REM  committee is allowed, start-new-term snapshot and transaction, an
REM  existing member list is kept, the open term without members shows the
REM  council table on the public endpoint, its president is the first
REM  council member, start-new-term saves that name as the president of
REM  the outgoing term, delete with its lists.
REM  Uses ONLY the local test accounts. Never touches the real Admin account.
REM  The test accounts are read from discover-tests.cmd, not repeated here.
REM  Run it on its own, not right after another test script: login limit.
REM  Every test term has TESTTERM in its Arabic president name and every
REM  test council member has TESTMEMBER in its Arabic name: leftovers of an
REM  interrupted run are deleted at the start and at the end.
REM  The council in office that existed before the test is saved to a file
REM  in TEMP, closed for the test, and put back exactly as it was at the end,
REM  also at the start of the next run if this one was interrupted.
REM ==================================================================
set "BASE=http://localhost:5246"
set "ACCOUNTS=%~dp0discover-tests.cmd"
set /a PASS=0, FAIL=0
set "Z=00000000-0000-0000-0000-000000000000"
set "STASH=%TEMP%\bsh-council-terms-open-term.json"
set "CT=/api/admin/council-terms"

call :account ADMIN_EMAIL
call :account ADMIN_PASS
call :account EDITOR_EMAIL
call :account EDITOR_PASS
if "%ADMIN_PASS%"=="" (
  echo Could not read the local test accounts from discover-tests.cmd.
  exit /b 1
)

set "WORK=%TEMP%\bsh-council-terms-tests"
if exist "%WORK%" rmdir /s /q "%WORK%"
mkdir "%WORK%"
pushd "%WORK%"

echo Bshatfine COUNCIL TERMS tests - %DATE% %TIME%

REM The API allows years up to next year: computed, not written down
for /f %%y in ('powershell -NoProfile -Command "(Get-Date).ToUniversalTime().Year + 1"') do set "NEXTY=%%y"
set /a AFTERNEXT=NEXTY+1
echo   next year for the API: %NEXTY%

REM Long texts
set "A10=aaaaaaaaaa"
set "A100=%A10%%A10%%A10%%A10%%A10%%A10%%A10%%A10%%A10%%A10%"
set "A150=%A100%%A10%%A10%%A10%%A10%%A10%"
set "A300=%A100%%A100%%A100%"
set "A500=%A100%%A100%%A100%%A100%%A100%"
REM 10, 30, 31 achievements and 10, 40, 41 members
set "AC={"textAr":"t"}"
set "AC10=%AC%,%AC%,%AC%,%AC%,%AC%,%AC%,%AC%,%AC%,%AC%,%AC%"
set "AC30=%AC10%,%AC10%,%AC10%"
set "AC31=%AC30%,%AC%"
set "MB={"nameAr":"m"}"
set "MB10=%MB%,%MB%,%MB%,%MB%,%MB%,%MB%,%MB%,%MB%,%MB%,%MB%"
set "MB40=%MB10%,%MB10%,%MB10%,%MB10%"
set "MB41=%MB40%,%MB%"

> login-admin.json  echo {"email":"%ADMIN_EMAIL%","password":"%ADMIN_PASS%"}
> login-editor.json echo {"email":"%EDITOR_EMAIL%","password":"%EDITOR_PASS%"}

REM T1: both languages, two achievements, two members
> t1.json echo {"startYear":1960,"endYear":1970,"isCommittee":false,"presidentAr":"رئيس TESTTERM 1","presidentEn":"President TESTTERM 1","noteAr":"ملاحظة الولاية 1","noteEn":"Note of term 1","achievements":[{"textAr":"إنجاز أ","textEn":"Achievement A"},{"textAr":"إنجاز ب"}],"members":[{"nameAr":"عضو أ","nameEn":"Member A","roleAr":"نائب الرئيس","roleEn":"Deputy head"},{"nameAr":"عضو ب"}]}
REM T2: Arabic only, blank English
> t2.json echo {"startYear":1970,"endYear":1975,"isCommittee":false,"presidentAr":"رئيس TESTTERM 2","presidentEn":"  ","noteAr":"ملاحظة الولاية 2","noteEn":"","achievements":[{"textAr":"إنجاز عربي فقط","textEn":" "}],"members":[{"nameAr":"عضو عربي","nameEn":"","roleAr":"عضو","roleEn":" "}]}
REM TC: a committee in the same start year as T2
> tc.json echo {"startYear":1970,"endYear":1980,"isCommittee":true,"presidentAr":"لجنة TESTTERM","presidentEn":"Committee TESTTERM","achievements":[],"members":[]}

REM a valid body to which each validation test adds one wrong field
REM set "..." drops the last quote, so the value ends with two
set "V="startYear":1980,"endYear":1990,"isCommittee":false,"presidentEn":"P""
> v-nopres.json     echo {%V%,"presidentAr":""}
> v-blankpres.json  echo {%V%,"presidentAr":"   "}
> v-longpres.json   echo {%V%,"presidentAr":"TESTTERM%A150%"}
> v-longnote.json   echo {%V%,"presidentAr":"رئيس TESTTERM v","noteAr":"%A500%a"}
> v-longnoteen.json echo {%V%,"presidentAr":"رئيس TESTTERM v","noteEn":"%A500%a"}
> v-longach.json    echo {%V%,"presidentAr":"رئيس TESTTERM v","achievements":[{"textAr":"%A300%a"}]}
> v-longachen.json  echo {%V%,"presidentAr":"رئيس TESTTERM v","achievements":[{"textAr":"t","textEn":"%A300%a"}]}
> v-noachar.json    echo {%V%,"presidentAr":"رئيس TESTTERM v","achievements":[{"textAr":"t"},{"textAr":"","textEn":"only English"}]}
> v-31ach.json      echo {%V%,"presidentAr":"رئيس TESTTERM v","achievements":[%AC31%]}
> v-longname.json   echo {%V%,"presidentAr":"رئيس TESTTERM v","members":[{"nameAr":"%A150%a"}]}
> v-longrole.json   echo {%V%,"presidentAr":"رئيس TESTTERM v","members":[{"nameAr":"m","roleAr":"%A100%a"}]}
> v-longroleen.json echo {%V%,"presidentAr":"رئيس TESTTERM v","members":[{"nameAr":"m","roleEn":"%A100%a"}]}
> v-nomemname.json  echo {%V%,"presidentAr":"رئيس TESTTERM v","members":[{"nameAr":" ","nameEn":"Only English"}]}
> v-41mem.json      echo {%V%,"presidentAr":"رئيس TESTTERM v","members":[%MB41%]}
> v-max.json        echo {%V%,"presidentAr":"TESTTERM%A100%%A10%%A10%%A10%%A10%aa","noteAr":"%A500%","noteEn":"%A500%","achievements":[{"textAr":"%A300%","textEn":"%A300%"},%AC10%,%AC10%,%AC%,%AC%,%AC%,%AC%,%AC%,%AC%,%AC%,%AC%,%AC%],"members":[{"nameAr":"%A150%","nameEn":"%A150%","roleAr":"%A100%","roleEn":"%A100%"},%MB10%,%MB10%,%MB10%,%MB%,%MB%,%MB%,%MB%,%MB%,%MB%,%MB%,%MB%,%MB%]}
set "Y="isCommittee":false,"presidentAr":"رئيس TESTTERM سنة""
> y-1899.json      echo {"startYear":1899,"endYear":1950,%Y%}
> y-1900.json      echo {"startYear":1900,"endYear":1900,%Y%}
> y-nostart.json   echo {"endYear":1950,%Y%}
> y-afternext.json echo {"startYear":%AFTERNEXT%,"endYear":null,"isCommittee":true,"presidentAr":"لجنة TESTTERM سنة"}
> y-next.json      echo {"startYear":%NEXTY%,"endYear":%NEXTY%,%Y%}
> y-endbefore.json echo {"startYear":1950,"endYear":1949,%Y%}
> y-endafter.json  echo {"startYear":1950,"endYear":%AFTERNEXT%,%Y%}

REM ==================================================================
echo.
echo === LOGIN ===
call :http 200 "Login - test Admin" POST "/api/auth/login" admin.txt login-admin.json
if not "%CODE%"=="200" (
  echo   STOPPED: the test Admin could not log in. 429 = wait one minute and run again.
  goto :end
)
call :http 200 "Login - test Editor" POST "/api/auth/login" editor.txt login-editor.json

REM leftovers of an interrupted run, and the saved council in office
call :sweep

curl -s -o before.json -b admin.txt -c admin.txt "%BASE%%CT%"
curl -s -o council-before.json -b admin.txt -c admin.txt "%BASE%/api/admin/council"
call :countterms before.json
echo   terms before the test: %TERMS%

REM ==================================================================
echo.
echo === THE COUNCIL IN OFFICE BEFORE THE TEST ===
call :stashopen

REM ==================================================================
echo.
echo === ACCESS ===
> snt-editor.json echo {"startYear":2000,"presidentAr":"رئيس TESTTERM محرر"}
call :http 401 "Admin list - not logged in" GET "%CT%" - -
call :http 401 "Create - not logged in" POST "%CT%" - t1.json
call :http 401 "Start a new term - not logged in" POST "%CT%/start-new-term" - snt-editor.json
call :http 200 "Admin list - Editor is allowed" GET "%CT%" editor.txt -
call :http 200 "Admin list - Admin is allowed" GET "%CT%" admin.txt -
call :http 403 "Start a new term - Editor is refused" POST "%CT%/start-new-term" editor.txt snt-editor.json
call :origin 403 "Origin - another website cannot create a term" "https://evil.example" POST "%CT%" t1.json
call :http 200 "Public list - Arabic, anyone" GET "/api/council-terms?lang=ar" - -
call :http 200 "Public list - English, anyone" GET "/api/council-terms?lang=en" - -
call :http 400 "Public list - unknown language refused" GET "/api/council-terms?lang=xx" - -
call :http 200 "Admin list after the refused calls" GET "%CT%" admin.txt -
call :check " | ForEach-Object { $_ } | Where-Object { $_.presidentAr -like '*TESTTERM*' } | Measure-Object | Select-Object -ExpandProperty Count" "0" "Refused calls - no test term was created"

REM ==================================================================
echo.
echo === CREATE AND READ ===
call :http 201 "Create term 1 - Editor is allowed" POST "%CT%" editor.txt t1.json
call :json ".id"
set "T1=%VAL%"
call :header "Location: %CT%/%T1%" 1 "Term 1 - Location header"
call :check ".isPublished" "False" "Term 1 - starts unpublished"
call :check ".startYear" "1960" "Term 1 - start year"
call :check ".endYear" "1970" "Term 1 - end year"
call :check ".isCommittee" "False" "Term 1 - not a committee"
call :check ".version -gt 0" "True" "Term 1 - has a version"
call :same ".presidentAr" t1.json presidentAr "Term 1 - Arabic president"
call :same ".presidentEn" t1.json presidentEn "Term 1 - English president"
call :same ".noteAr" t1.json noteAr "Term 1 - Arabic note"
call :same ".noteEn" t1.json noteEn "Term 1 - English note"
call :check ".achievements.Count" "2" "Term 1 - 2 achievements"
call :same ".achievements[0].textAr" t1.json "achievements[0].textAr" "Term 1 - first achievement in Arabic"
call :same ".achievements[0].textEn" t1.json "achievements[0].textEn" "Term 1 - first achievement in English"
call :check ".achievements[1].textEn" "null" "Term 1 - second achievement has no English"
call :check ".members.Count" "2" "Term 1 - 2 members"
call :same ".members[0].nameAr" t1.json "members[0].nameAr" "Term 1 - first member Arabic name"
call :same ".members[0].roleEn" t1.json "members[0].roleEn" "Term 1 - first member English role"
call :check ".members[1].roleAr" "null" "Term 1 - second member has no role"

call :http 201 "Create term 2 - Arabic only" POST "%CT%" admin.txt t2.json
call :json ".id"
set "T2=%VAL%"
call :check ".presidentEn" "null" "Term 2 - blank English president saved as null"
call :check ".noteEn" "null" "Term 2 - empty English note saved as null"
call :check ".achievements[0].textEn" "null" "Term 2 - blank English achievement saved as null"
call :check ".members[0].nameEn" "null" "Term 2 - empty English member name saved as null"
call :check ".members[0].roleEn" "null" "Term 2 - blank English role saved as null"

call :http 201 "Create a committee - same start year as term 2" POST "%CT%" editor.txt tc.json
call :json ".id"
set "TC=%VAL%"
call :check ".isCommittee" "True" "Committee - saved as a committee"
call :check ".achievements.Count + $j.members.Count" "0" "Committee - empty lists"

call :http 200 "Admin GET one term - Editor" GET "%CT%/%T1%" editor.txt -
call :check ".id" "%T1%" "Admin GET one - right term"
call :check ".members.Count" "2" "Admin GET one - with its members"
call :http 404 "Admin GET one - unknown term" GET "%CT%/%Z%" admin.txt -

REM ==================================================================
echo.
echo === PUBLISH AND UNPUBLISH ===
call :http 200 "Public list before publishing" GET "/api/council-terms?lang=ar" - -
call :has "%T1%" 0 "Unpublished term 1 is not public"
call :http 401 "Publish - not logged in" POST "%CT%/%T1%/publish" - -
call :http 404 "Publish - unknown term" POST "%CT%/%Z%/publish" admin.txt -
call :http 200 "Publish term 1 - Editor" POST "%CT%/%T1%/publish" editor.txt -
call :check ".isPublished" "True" "Publish - term 1 is published"
call :http 200 "Public list after publishing" GET "/api/council-terms?lang=ar" - -
call :has "%T1%" 1 "Published term 1 is public"
call :has "%T2%" 0 "Term 2 still not public"
call :http 200 "Unpublish term 1 - Admin" POST "%CT%/%T1%/unpublish" admin.txt -
call :check ".isPublished" "False" "Unpublish - term 1 is hidden"
call :http 200 "Public list after unpublishing" GET "/api/council-terms?lang=en" - -
call :has "%T1%" 0 "Unpublished term 1 is gone again"
call :http 404 "Unpublish - unknown term" POST "%CT%/%Z%/unpublish" editor.txt -
call :http 200 "Publish term 1 again" POST "%CT%/%T1%/publish" admin.txt -
call :http 200 "Publish term 2" POST "%CT%/%T2%/publish" editor.txt -
call :http 200 "Publish the committee" POST "%CT%/%TC%/publish" editor.txt -

REM ==================================================================
echo.
echo === LANGUAGES ===
call :http 200 "Public list - Arabic" GET "/api/council-terms?lang=ar" - -
call :samepub "%T1%" president t1.json presidentAr "Public ar - term 1 Arabic president"
call :samepub "%T1%" note t1.json noteAr "Public ar - term 1 Arabic note"
call :samepub "%T1%" "achievements[0]" t1.json "achievements[0].textAr" "Public ar - term 1 highlight in Arabic"
call :samepub "%T1%" "members[0].name" t1.json "members[0].nameAr" "Public ar - term 1 member in Arabic"
call :samepub "%T1%" "members[0].role" t1.json "members[0].roleAr" "Public ar - term 1 role in Arabic"
call :check ".Where({ $_.id -eq '%T1%' })[0].startYear" "1960" "Public ar - start year"
call :check ".Where({ $_.id -eq '%T1%' })[0].endYear" "1970" "Public ar - end year"
call :check ".Where({ $_.id -eq '%T1%' })[0].isCommittee" "False" "Public ar - isCommittee"
call :check ".Where({ $_.id -eq '%TC%' })[0].isCommittee" "True" "Public ar - the committee is marked"
call :check ".Where({ $_.id -eq '%T1%' })[0].achievements.Count" "2" "Public ar - 2 achievements"
call :http 200 "Public list - English" GET "/api/council-terms?lang=en" - -
call :samepub "%T1%" president t1.json presidentEn "Public en - term 1 English president"
call :samepub "%T1%" note t1.json noteEn "Public en - term 1 English note"
call :samepub "%T1%" "achievements[0]" t1.json "achievements[0].textEn" "Public en - term 1 English highlight"
call :samepub "%T1%" "achievements[1]" t1.json "achievements[1].textAr" "Public en - achievement without English falls back to Arabic"
call :samepub "%T1%" "members[0].name" t1.json "members[0].nameEn" "Public en - member English name"
call :samepub "%T1%" "members[0].role" t1.json "members[0].roleEn" "Public en - member English role"
call :samepub "%T1%" "members[1].name" t1.json "members[1].nameAr" "Public en - member without English name falls back to Arabic"
call :check ".Where({ $_.id -eq '%T1%' })[0].members[1].role" "null" "Public en - member without a role has role null"
call :samepub "%T2%" president t2.json presidentAr "Public en - term 2 president falls back to Arabic"
call :samepub "%T2%" note t2.json noteAr "Public en - term 2 note falls back to Arabic"
call :samepub "%T2%" "achievements[0]" t2.json "achievements[0].textAr" "Public en - term 2 achievement falls back to Arabic"
call :samepub "%T2%" "members[0].name" t2.json "members[0].nameAr" "Public en - term 2 member name falls back to Arabic"
call :samepub "%T2%" "members[0].role" t2.json "members[0].roleAr" "Public en - term 2 role falls back to Arabic"

REM ==================================================================
echo.
echo === PUBLIC ORDER ===
REM by start year, and the council before the committee of the same year
call :check ".id.IndexOf('%T1%') -lt $j.id.IndexOf('%T2%')" "True" "Order - 1960 before 1970"
call :check ".id.IndexOf('%T2%') -lt $j.id.IndexOf('%TC%')" "True" "Order - council 1970 before committee 1970"
call :check ".startYear -join ',' -eq (($j.startYear | Sort-Object) -join ',')" "True" "Order - the whole public list goes by start year"
call :http 200 "Admin list order" GET "%CT%" admin.txt -
call :check ".id.IndexOf('%T2%') -lt $j.id.IndexOf('%TC%')" "True" "Order - admin list also council before committee"

REM ==================================================================
echo.
echo === VALIDATION: texts and lists ===
call :http 400 "Create - empty Arabic president refused" POST "%CT%" admin.txt v-nopres.json
call :check ".detail.Contains('Arabic president name')" "True" "Empty president - the message names the field"
call :http 400 "Create - blank Arabic president refused" POST "%CT%" admin.txt v-blankpres.json
call :http 400 "Create - president over 150 characters refused" POST "%CT%" editor.txt v-longpres.json
call :check ".detail.Contains('150')" "True" "Long president - the message names the limit"
call :http 400 "Create - Arabic note of 501 characters refused" POST "%CT%" admin.txt v-longnote.json
call :check ".detail.Contains('Arabic note') -and $j.detail.Contains('500')" "True" "Long Arabic note - field and limit named"
call :http 400 "Create - English note of 501 characters refused" POST "%CT%" admin.txt v-longnoteen.json
call :check ".detail.Contains('English note')" "True" "Long English note - field named"
call :http 400 "Create - achievement of 301 characters refused" POST "%CT%" editor.txt v-longach.json
call :check ".detail.Contains('achievement 1') -and $j.detail.Contains('300')" "True" "Long achievement - number and limit named"
call :http 400 "Create - English achievement of 301 characters refused" POST "%CT%" admin.txt v-longachen.json
call :check ".detail.Contains('English text of achievement 1')" "True" "Long English achievement - named"
call :http 400 "Create - achievement without Arabic text refused" POST "%CT%" admin.txt v-noachar.json
call :check ".detail.Contains('Arabic text of achievement 2')" "True" "Achievement without Arabic - the message names number 2"
call :http 400 "Create - 31 achievements refused" POST "%CT%" admin.txt v-31ach.json
call :check ".detail.Contains('30 achievements')" "True" "31 achievements - the message names the limit of 30"
call :http 400 "Create - member name of 151 characters refused" POST "%CT%" editor.txt v-longname.json
call :check ".detail.Contains('name of member 1') -and $j.detail.Contains('150')" "True" "Long member name - number and limit named"
call :http 400 "Create - Arabic role of 101 characters refused" POST "%CT%" admin.txt v-longrole.json
call :check ".detail.Contains('Arabic role of member 1') -and $j.detail.Contains('100')" "True" "Long Arabic role - field and limit named"
call :http 400 "Create - English role of 101 characters refused" POST "%CT%" admin.txt v-longroleen.json
call :check ".detail.Contains('English role of member 1')" "True" "Long English role - field named"
call :http 400 "Create - member without Arabic name refused" POST "%CT%" admin.txt v-nomemname.json
call :check ".detail.Contains('Arabic name of member 1')" "True" "Member without Arabic name - named"
call :http 400 "Create - 41 members refused" POST "%CT%" editor.txt v-41mem.json
call :check ".detail.Contains('40 members')" "True" "41 members - the message names the limit of 40"
call :http 201 "Create - every limit exactly: 150, 500, 300, 30 achievements, 150, 100, 40 members" POST "%CT%" admin.txt v-max.json
call :json ".id"
set "TMAX=%VAL%"
call :check ".presidentAr.Length" "150" "Limits - president of 150 characters saved"
call :check ".noteEn.Length" "500" "Limits - note of 500 characters saved"
call :check ".achievements.Count" "30" "Limits - 30 achievements saved"
call :check ".achievements[0].textEn.Length" "300" "Limits - achievement of 300 characters saved"
call :check ".members.Count" "40" "Limits - 40 members saved"
call :check ".members[0].nameEn.Length" "150" "Limits - member name of 150 characters saved"
call :check ".members[0].roleAr.Length" "100" "Limits - role of 100 characters saved"
call :http 204 "Limits - delete the longest term" DELETE "%CT%/%TMAX%" admin.txt -

REM ==================================================================
echo.
echo === VALIDATION: years ===
call :http 400 "Year - start 1899 refused" POST "%CT%" admin.txt y-1899.json
call :check ".detail.Contains('start year') -and $j.detail.Contains('1900') -and $j.detail.Contains('%NEXTY%')" "True" "Start 1899 - the message names 1900 and %NEXTY%"
call :http 400 "Year - missing start year refused" POST "%CT%" admin.txt y-nostart.json
call :check ".detail.Contains('start year')" "True" "Missing start year - the message says so"
call :http 400 "Year - start after next year refused" POST "%CT%" editor.txt y-afternext.json
call :http 400 "Year - end before start refused" POST "%CT%" admin.txt y-endbefore.json
call :check ".detail.Contains('end year')" "True" "End before start - the message names the end year"
call :http 400 "Year - end after next year refused" POST "%CT%" admin.txt y-endafter.json
call :check ".detail.Contains('end year')" "True" "End after next year - the message names the end year"
call :http 201 "Year - start and end 1900 accepted" POST "%CT%" admin.txt y-1900.json
call :json ".id"
set "TY1=%VAL%"
call :check ".startYear -eq 1900 -and $j.endYear -eq 1900" "True" "Year 1900 - end equal to start accepted"
call :http 201 "Year - start and end next year accepted" POST "%CT%" editor.txt y-next.json
call :json ".id"
set "TY2=%VAL%"
call :http 204 "Year - delete the 1900 term" DELETE "%CT%/%TY1%" admin.txt -
call :http 204 "Year - delete the next-year term" DELETE "%CT%/%TY2%" admin.txt -
call :http 200 "Admin list after the refused creates" GET "%CT%" admin.txt -
call :check " | ForEach-Object { $_ } | Where-Object { $_.presidentAr -like '*TESTTERM*' } | Measure-Object | Select-Object -ExpandProperty Count" "3" "Refused creates - still 3 test terms"

REM ==================================================================
echo.
echo === UPDATE AND VERSIONS ===
call :getver "%CT%/%T1%" admin.txt
set "T1V=%VER%"
> t1-up.json echo {"startYear":1961,"endYear":1970,"isCommittee":false,"presidentAr":"رئيس TESTTERM 1 معدل","presidentEn":"President TESTTERM 1 edited","noteAr":"ملاحظة الولاية 1","noteEn":"Note of term 1","achievements":[{"textAr":"إنجاز أ","textEn":"Achievement A"},{"textAr":"إنجاز ب"}],"members":[{"nameAr":"عضو أ","nameEn":"Member A","roleAr":"نائب الرئيس","roleEn":"Deputy head"},{"nameAr":"عضو ب"}],"version":%T1V%}
> t1-nover.json echo {"startYear":1961,"endYear":1970,"isCommittee":false,"presidentAr":"رئيس TESTTERM 1"}
call :http 401 "Update - not logged in" PUT "%CT%/%T1%" - t1-up.json
call :http 200 "Update term 1 with the current version - Editor" PUT "%CT%/%T1%" editor.txt t1-up.json
call :same ".presidentAr" t1-up.json presidentAr "Update - Arabic president changed"
call :check ".startYear" "1961" "Update - start year changed"
call :check ".isPublished" "True" "Update - still published"
call :check ".version -ne %T1V%" "True" "Update - the version changes"
call :check ".updatedAt -ne $null" "True" "Update - updatedAt is set"
call :json ".version"
set "T1V2=%VAL%"
call :http 409 "Update term 1 - stale version refused" PUT "%CT%/%T1%" admin.txt t1-up.json
call :check ".status" "409" "Stale version - problem details"
call :http 400 "Update term 1 - missing version refused" PUT "%CT%/%T1%" admin.txt t1-nover.json
call :check ".detail.Contains('version')" "True" "Missing version - the message says so"
call :http 404 "Update - unknown term" PUT "%CT%/%Z%" admin.txt t1-up.json
call :http 200 "Admin GET term 1 after refused updates" GET "%CT%/%T1%" admin.txt -
call :same ".presidentAr" t1-up.json presidentAr "Refused updates - term 1 keeps the saved texts"
call :check ".version" "%T1V2%" "Refused updates - version unchanged"

REM ==================================================================
echo.
echo === WHOLE LISTS: remove, add and reorder ===
REM B removed, C added first, A second; members swapped
> t1-lists.json echo {"startYear":1961,"endYear":1970,"isCommittee":false,"presidentAr":"رئيس TESTTERM 1 معدل","presidentEn":"President TESTTERM 1 edited","noteAr":"ملاحظة الولاية 1","noteEn":"Note of term 1","achievements":[{"textAr":"إنجاز ج جديد","textEn":"Achievement C new"},{"textAr":"إنجاز أ","textEn":"Achievement A"}],"members":[{"nameAr":"عضو ب"},{"nameAr":"عضو أ","nameEn":"Member A","roleAr":"نائب الرئيس","roleEn":"Deputy head"},{"nameAr":"عضو ج"}],"version":%T1V2%}
call :http 200 "Lists - replace and reorder" PUT "%CT%/%T1%" admin.txt t1-lists.json
call :check ".achievements.Count" "2" "Lists - still 2 achievements"
call :same ".achievements[0].textAr" t1-lists.json "achievements[0].textAr" "Lists - the new achievement is first"
call :same ".achievements[1].textAr" t1-lists.json "achievements[1].textAr" "Lists - achievement A moved to second"
call :check ".achievements.textAr -join '|' -eq ((Get-Content -Raw -Encoding UTF8 t1-lists.json | ConvertFrom-Json).achievements.textAr -join '|')" "True" "Lists - exactly the sent achievements, B is gone"
call :check ".members.Count" "3" "Lists - 3 members"
call :same ".members[0].nameAr" t1-lists.json "members[0].nameAr" "Lists - member B is first"
call :same ".members[1].nameAr" t1-lists.json "members[1].nameAr" "Lists - member A is second"
call :same ".members[2].nameAr" t1-lists.json "members[2].nameAr" "Lists - new member C is third"
call :same ".members[1].roleEn" t1-lists.json "members[1].roleEn" "Lists - member A keeps its role"
call :json ".version"
set "T1V3=%VAL%"
call :dbcount CouncilTermAchievements "%T1%" "2" "Database - only 2 achievement rows for term 1"
call :dbcount CouncilTermMembers "%T1%" "3" "Database - only 3 member rows for term 1"
call :http 200 "Public list - Arabic after reorder" GET "/api/council-terms?lang=ar" - -
call :samepub "%T1%" "achievements[0]" t1-lists.json "achievements[0].textAr" "Public ar - new highlight first"
call :samepub "%T1%" "members[0].name" t1-lists.json "members[0].nameAr" "Public ar - members in the new order"
call :http 200 "Public list - English after reorder" GET "/api/council-terms?lang=en" - -
call :samepub "%T1%" "achievements[0]" t1-lists.json "achievements[0].textEn" "Public en - new highlight in English"
call :samepub "%T1%" "members[0].name" t1-lists.json "members[0].nameAr" "Public en - member B without English shows Arabic"

> t1-refused.json echo {"startYear":1961,"endYear":1970,"isCommittee":false,"presidentAr":"رئيس TESTTERM 1 معدل","achievements":[{"textAr":"%A300%a"}],"members":[],"version":%T1V3%}
call :http 400 "Lists - a refused save" PUT "%CT%/%T1%" admin.txt t1-refused.json
call :http 200 "Admin GET term 1 after the refused save" GET "%CT%/%T1%" admin.txt -
call :check ".achievements.Count + $j.members.Count" "5" "Refused save - the lists are unchanged"
call :check ".version" "%T1V3%" "Refused save - version unchanged"

> t1-empty.json echo {"startYear":1961,"endYear":1970,"isCommittee":false,"presidentAr":"رئيس TESTTERM 1 معدل","presidentEn":"President TESTTERM 1 edited","achievements":[],"members":[],"version":%T1V3%}
call :http 200 "Lists - empty lists remove everything" PUT "%CT%/%T1%" editor.txt t1-empty.json
call :check ".achievements.Count + $j.members.Count" "0" "Empty lists - no achievements or members left"
call :check ".noteAr" "null" "Empty lists - a missing note is cleared too"
call :json ".version"
> t1-nolists.json echo {"startYear":1961,"endYear":1970,"isCommittee":false,"presidentAr":"رئيس TESTTERM 1 معدل","version":%VAL%}
call :http 200 "Lists - missing lists are saved as empty" PUT "%CT%/%T1%" admin.txt t1-nolists.json
call :check ".achievements.Count + $j.members.Count" "0" "Missing lists - still empty"
call :dbcount CouncilTermMembers "%T1%" "0" "Database - no member rows left for term 1"

REM ==================================================================
echo.
echo === ONE COUNCIL IN OFFICE ===
> open.json echo {"startYear":2010,"endYear":null,"isCommittee":false,"presidentAr":"رئيس TESTTERM في الولاية","presidentEn":"President TESTTERM in office","noteAr":"المجلس الحالي للاختبار","achievements":[{"textAr":"إنجاز المجلس الحالي"}],"members":[]}
> open2.json echo {"startYear":2012,"endYear":null,"isCommittee":false,"presidentAr":"رئيس TESTTERM ثان","achievements":[],"members":[]}
> opencom.json echo {"startYear":2015,"endYear":null,"isCommittee":true,"presidentAr":"لجنة TESTTERM مفتوحة","achievements":[],"members":[]}
call :http 201 "Open council - created" POST "%CT%" admin.txt open.json
call :json ".id"
set "OPEN=%VAL%"
call :check ".endYear" "null" "Open council - no end year"
call :http 400 "Open council - a second one is refused" POST "%CT%" editor.txt open2.json
call :check ".detail.Contains('Only one council')" "True" "Second open council - clear message"
call :check ".detail.Contains('Start a new council term')" "True" "Second open council - the message points to Start a new council term"
call :getver "%CT%/%T2%" admin.txt
> t2-open.json echo {"startYear":1970,"endYear":null,"isCommittee":false,"presidentAr":"رئيس TESTTERM 2","version":%VER%}
call :http 400 "Open council - removing the end year of another term is refused" PUT "%CT%/%T2%" admin.txt t2-open.json
call :check ".detail.Contains('Only one council')" "True" "Second open council by update - clear message"
call :http 201 "Open committee - a committee without end year is allowed" POST "%CT%" admin.txt opencom.json
call :json ".id"
set "OPENCOM=%VAL%"
call :check ".endYear -eq $null -and $j.isCommittee" "True" "Open committee - saved without end year"
call :getver "%CT%/%OPEN%" admin.txt
> open-up.json echo {"startYear":2010,"endYear":null,"isCommittee":false,"presidentAr":"رئيس TESTTERM في الولاية","presidentEn":"President TESTTERM in office","noteAr":"المجلس الحالي للاختبار","achievements":[{"textAr":"إنجاز المجلس الحالي"}],"members":[],"version":%VER%}
call :http 200 "Open council - saving it again keeps it open" PUT "%CT%/%OPEN%" editor.txt open-up.json
call :check ".endYear" "null" "Open council - still without end year"
call :http 200 "Admin list - exactly one open council" GET "%CT%" admin.txt -
call :check " | ForEach-Object { $_ } | Where-Object { $_.endYear -eq $null -and -not $_.isCommittee } | Measure-Object | Select-Object -ExpandProperty Count" "1" "One open council in the list"

REM ==================================================================
echo.
echo === THE OPEN TERM WITHOUT MEMBERS SHOWS THE COUNCIL TABLE ===
REM three test council members, the third one deactivated
> m1.json echo {"nameAr":"عضو TESTMEMBER 1","nameEn":"Member TESTMEMBER 1","positionAr":"منصب اختبار 1","positionEn":"Test position 1"}
> m2.json echo {"nameAr":"عضو TESTMEMBER 2","positionAr":"منصب اختبار 2"}
> m3.json echo {"nameAr":"عضو TESTMEMBER 3 غير نشط","nameEn":"Member TESTMEMBER 3 inactive","positionAr":"منصب اختبار 3","positionEn":"Test position 3"}
call :http 201 "Council member TESTMEMBER 1 added" POST "/api/admin/council" admin.txt m1.json
call :json ".id"
set "CM1=%VAL%"
call :http 201 "Council member TESTMEMBER 2 added" POST "/api/admin/council" admin.txt m2.json
call :json ".id"
set "CM2=%VAL%"
call :http 201 "Council member TESTMEMBER 3 added" POST "/api/admin/council" admin.txt m3.json
call :json ".id"
set "CM3=%VAL%"
call :http 200 "Council member TESTMEMBER 3 deactivated" POST "/api/admin/council/%CM3%/deactivate" admin.txt -
call :http 200 "Publish the open council" POST "%CT%/%OPEN%/publish" admin.txt -
curl -s -o council-admin.json -b admin.txt -c admin.txt "%BASE%/api/admin/council"
curl -s -o council-ar.json "%BASE%/api/council?lang=ar"
curl -s -o council-en.json "%BASE%/api/council?lang=en"
call :http 200 "Public list - Arabic with the open council" GET "/api/council-terms?lang=ar" - -
call :check ".Where({ $_.id -eq '%OPEN%' })[0].members.Count -eq @(Get-Content -Raw -Encoding UTF8 council-ar.json | ConvertFrom-Json | ForEach-Object { $_ }).Count" "True" "Public ar - as many members as the public council"
call :check ".Where({ $_.id -eq '%OPEN%' })[0].members.Count -ge 2" "True" "Public ar - the open council has the council members"
call :check ".Where({ $_.id -eq '%OPEN%' })[0].members.name -join '|' -eq ((Get-Content -Raw -Encoding UTF8 council-ar.json | ConvertFrom-Json).name -join '|')" "True" "Public ar - same names in the same order as the council"
call :check ".Where({ $_.id -eq '%OPEN%' })[0].members.role -join '|' -eq ((Get-Content -Raw -Encoding UTF8 council-ar.json | ConvertFrom-Json).position -join '|')" "True" "Public ar - roles are the council positions"
call :check ".Where({ $_.id -eq '%OPEN%' })[0].members.Where({ $_.name -like '*TESTMEMBER 3*' }).Count" "0" "Public ar - the deactivated member is left out"
call :check ".Where({ $_.id -eq '%OPEN%' })[0].members.Where({ $_.name -like '*TESTMEMBER 1*' }).Count" "1" "Public ar - an active test member is in"
call :check ".Where({ $_.id -eq '%OPEN%' })[0].president -eq @(Get-Content -Raw -Encoding UTF8 council-ar.json | ConvertFrom-Json | ForEach-Object { $_ })[0].name" "True" "Public ar - the president is the first council member"
call :check ".Where({ $_.id -eq '%T2%' })[0].members.Count" "1" "Public ar - a closed term keeps its own members"
call :http 200 "Public list - English with the open council" GET "/api/council-terms?lang=en" - -
call :check ".Where({ $_.id -eq '%OPEN%' })[0].members.name -join '|' -eq ((Get-Content -Raw -Encoding UTF8 council-en.json | ConvertFrom-Json).name -join '|')" "True" "Public en - same names as the English council"
call :check ".Where({ $_.id -eq '%OPEN%' })[0].president -eq @(Get-Content -Raw -Encoding UTF8 council-en.json | ConvertFrom-Json | ForEach-Object { $_ })[0].name" "True" "Public en - the president is the first council member"
call :check ".Where({ $_.id -eq '%OPEN%' })[0].members.Where({ $_.name -eq 'Member TESTMEMBER 1' }).Count" "1" "Public en - the English member name is used"
call :check ".Where({ $_.id -eq '%OPEN%' })[0].members.Where({ $_.role -eq 'Test position 1' }).Count" "1" "Public en - the English position is used as the role"
call :check ".Where({ $_.id -eq '%OPEN%' })[0].members.Where({ $_.name -like '*TESTMEMBER 2' -and $_.name -notlike 'Member*' }).Count" "1" "Public en - a member without English shows the Arabic name"
call :http 200 "Admin GET the open council" GET "%CT%/%OPEN%" admin.txt -
call :check ".members.Count" "0" "Admin - the open council itself still has no saved members"

REM ==================================================================
echo.
echo === START A NEW TERM ===
> snt-before.json echo {"startYear":2009,"presidentAr":"رئيس TESTTERM قبل","presidentEn":"Too early"}
> snt-nostart.json echo {"presidentAr":"رئيس TESTTERM بدون سنة"}
> snt-nopres.json echo {"startYear":2018,"presidentAr":" "}
> snt-late.json echo {"startYear":%AFTERNEXT%,"presidentAr":"رئيس TESTTERM متأخر"}
> snt1.json echo {"startYear":2018,"presidentAr":"رئيس TESTTERM جديد 1","presidentEn":"President TESTTERM new 1"}
call :http 400 "Start new term - missing start year refused" POST "%CT%/start-new-term" admin.txt snt-nostart.json
call :check ".detail.Contains('start year')" "True" "Missing start year - the message says so"
call :http 400 "Start new term - before the current council refused" POST "%CT%/start-new-term" admin.txt snt-before.json
call :check ".detail.Contains('2010')" "True" "Too early - the message names the current start year"
call :http 400 "Start new term - missing president refused" POST "%CT%/start-new-term" admin.txt snt-nopres.json
call :http 400 "Start new term - start after next year refused" POST "%CT%/start-new-term" admin.txt snt-late.json
call :http 200 "Open council after the refused starts" GET "%CT%/%OPEN%" admin.txt -
call :check ".endYear" "null" "Refused starts - nothing happened, the council is still open"
call :check ".members.Count" "0" "Refused starts - no members were copied, the transaction was undone"
call :http 200 "Admin list after the refused starts" GET "%CT%" admin.txt -
call :check " | ForEach-Object { $_ } | Where-Object { $_.endYear -eq $null -and -not $_.isCommittee } | Measure-Object | Select-Object -ExpandProperty Count" "1" "Refused starts - still exactly one open council"

call :http 201 "Start new term - test Admin, 2018" POST "%CT%/start-new-term" admin.txt snt1.json
call :json ".id"
set "NEW1=%VAL%"
call :header "Location: %CT%/%NEW1%" 1 "New term - Location header"
call :check ".startYear" "2018" "New term - start year"
call :check ".endYear" "null" "New term - open, no end year"
call :check ".isCommittee" "False" "New term - a council"
call :same ".presidentAr" snt1.json presidentAr "New term - Arabic president"
call :same ".presidentEn" snt1.json presidentEn "New term - English president"
call :check ".isPublished" "True" "New term - published, like the outgoing one"
call :check ".achievements.Count + $j.members.Count" "0" "New term - empty lists"
call :http 200 "Outgoing term after start" GET "%CT%/%OPEN%" admin.txt -
call :check ".endYear" "2018" "Outgoing term - closed with the new start year"
call :check ".isPublished" "True" "Outgoing term - still published"
call :same ".noteAr" open.json noteAr "Outgoing term - note kept"
call :check ".achievements.Count" "1" "Outgoing term - achievements kept"
call :check ".members.Count -eq @(Get-Content -Raw -Encoding UTF8 council-admin.json | ConvertFrom-Json | ForEach-Object { $_ } | Where-Object { $_.isActive }).Count" "True" "Outgoing term - got every active council member"
call :check ".members.nameAr -join '|' -eq (@(Get-Content -Raw -Encoding UTF8 council-admin.json | ConvertFrom-Json | ForEach-Object { $_ } | Where-Object { $_.isActive } | Sort-Object displayOrder).nameAr -join '|')" "True" "Outgoing term - members in the council order"
call :check ".members.roleAr -join '|' -eq (@(Get-Content -Raw -Encoding UTF8 council-admin.json | ConvertFrom-Json | ForEach-Object { $_ } | Where-Object { $_.isActive } | Sort-Object displayOrder).positionAr -join '|')" "True" "Outgoing term - roles are the Arabic positions"
call :check ".members.nameEn -join '|' -eq (@(Get-Content -Raw -Encoding UTF8 council-admin.json | ConvertFrom-Json | ForEach-Object { $_ } | Where-Object { $_.isActive } | Sort-Object displayOrder).nameEn -join '|')" "True" "Outgoing term - English names copied"
call :check ".members.Where({ $_.nameAr -like '*TESTMEMBER 3*' }).Count" "0" "Outgoing term - the deactivated member was not copied"
call :check ".members.Where({ $_.nameAr -like '*TESTMEMBER 1*' }).Count" "1" "Outgoing term - an active test member was copied"
call :check ".presidentAr -eq @(Get-Content -Raw -Encoding UTF8 council-admin.json | ConvertFrom-Json | ForEach-Object { $_ } | Where-Object { $_.isActive } | Sort-Object displayOrder)[0].nameAr" "True" "Outgoing term - Arabic president is the first council member"
call :check ".presidentEn -eq @(Get-Content -Raw -Encoding UTF8 council-admin.json | ConvertFrom-Json | ForEach-Object { $_ } | Where-Object { $_.isActive } | Sort-Object displayOrder)[0].nameEn" "True" "Outgoing term - English president is the first council member's"
call :http 200 "Admin list after start" GET "%CT%" admin.txt -
call :check ".Where({ $_.endYear -eq $null -and -not $_.isCommittee }).id -join ','" "%NEW1%" "After start - the new term is the only open council"
call :check ".Where({ $_.id -eq '%OPENCOM%' })[0].endYear" "null" "After start - the open committee is left alone"
call :http 200 "Public list after start" GET "/api/council-terms?lang=ar" - -
call :has "%NEW1%" 1 "Public - the new term is visible"
call :check ".Where({ $_.id -eq '%NEW1%' })[0].members.name -join '|' -eq ((Get-Content -Raw -Encoding UTF8 council-ar.json | ConvertFrom-Json).name -join '|')" "True" "Public - the new term shows the council table"
call :check ".Where({ $_.id -eq '%OPEN%' })[0].members.name -join '|' -eq ((Get-Content -Raw -Encoding UTF8 council-ar.json | ConvertFrom-Json).name -join '|')" "True" "Public - the outgoing term shows its saved copy"
call :check ".Where({ $_.id -eq '%OPEN%' })[0].endYear" "2018" "Public - the outgoing term has its end year"
call :check ".Where({ $_.id -eq '%OPEN%' })[0].president -eq @(Get-Content -Raw -Encoding UTF8 council-ar.json | ConvertFrom-Json | ForEach-Object { $_ })[0].name" "True" "Public - the outgoing term keeps the head as its president"

echo.
echo --- an existing member list is not overwritten ---
call :getver "%CT%/%NEW1%" admin.txt
> new1-members.json echo {"startYear":2018,"endYear":null,"isCommittee":false,"presidentAr":"رئيس TESTTERM جديد 1","presidentEn":"President TESTTERM new 1","achievements":[],"members":[{"nameAr":"عضو محفوظ TESTTERM","roleAr":"دور محفوظ"}],"version":%VER%}
call :http 200 "New term 1 - its own member list saved" PUT "%CT%/%NEW1%" editor.txt new1-members.json
call :check ".members.Count" "1" "New term 1 - 1 saved member"
> snt2.json echo {"startYear":2020,"presidentAr":"رئيس TESTTERM جديد 2"}
call :http 201 "Start new term - 2020" POST "%CT%/start-new-term" admin.txt snt2.json
call :json ".id"
set "NEW2=%VAL%"
call :check ".presidentEn" "null" "New term 2 - no English president"
call :http 200 "New term 1 after the second start" GET "%CT%/%NEW1%" admin.txt -
call :check ".endYear" "2020" "New term 1 - closed in 2020"
call :check ".members.Count" "1" "New term 1 - keeps its own single member, not the council"
call :same ".members[0].nameAr" new1-members.json "members[0].nameAr" "New term 1 - the saved member is unchanged"

echo.
echo --- an unpublished outgoing term gives an unpublished new one ---
call :http 200 "Unpublish new term 2" POST "%CT%/%NEW2%/unpublish" admin.txt -
> snt3.json echo {"startYear":2022,"presidentAr":"رئيس TESTTERM جديد 3","presidentEn":"President TESTTERM new 3"}
call :http 201 "Start new term - 2022" POST "%CT%/start-new-term" admin.txt snt3.json
call :json ".id"
set "NEW3=%VAL%"
call :check ".isPublished" "False" "New term 3 - unpublished, like the outgoing one"
call :http 200 "New term 2 after the third start" GET "%CT%/%NEW2%" admin.txt -
call :check ".endYear" "2022" "New term 2 - closed in 2022"
call :check ".members.Count -ge 2" "True" "New term 2 - got the council members"
call :http 200 "Public list after the third start" GET "/api/council-terms?lang=ar" - -
call :has "%NEW3%" 0 "Public - the unpublished new term is hidden"

REM ==================================================================
echo.
echo === DELETE ===
call :http 401 "Delete - not logged in" DELETE "%CT%/%T1%" - -
call :http 404 "Delete - unknown term" DELETE "%CT%/%Z%" admin.txt -
call :http 204 "Delete the outgoing term with its members - Editor" DELETE "%CT%/%OPEN%" editor.txt -
call :dbcount CouncilTermMembers "%OPEN%" "0" "Delete - its member rows are gone"
call :dbcount CouncilTermAchievements "%OPEN%" "0" "Delete - its achievement rows are gone"
call :http 404 "Delete - twice gives 404" DELETE "%CT%/%OPEN%" admin.txt -
call :http 404 "Delete - admin GET gives 404" GET "%CT%/%OPEN%" admin.txt -
call :http 200 "Public list after delete" GET "/api/council-terms?lang=ar" - -
call :has "%OPEN%" 0 "Delete - gone from the public list"
call :http 204 "Delete term 1" DELETE "%CT%/%T1%" admin.txt -
call :http 204 "Delete term 2" DELETE "%CT%/%T2%" editor.txt -
call :http 204 "Delete the committee" DELETE "%CT%/%TC%" admin.txt -
call :http 204 "Delete the open committee" DELETE "%CT%/%OPENCOM%" admin.txt -
call :http 204 "Delete new term 1" DELETE "%CT%/%NEW1%" admin.txt -
call :http 204 "Delete new term 2" DELETE "%CT%/%NEW2%" admin.txt -
call :http 204 "Delete new term 3" DELETE "%CT%/%NEW3%" admin.txt -
call :http 204 "Delete council member TESTMEMBER 1" DELETE "/api/admin/council/%CM1%" admin.txt -
call :http 204 "Delete council member TESTMEMBER 2" DELETE "/api/admin/council/%CM2%" admin.txt -
call :http 204 "Delete council member TESTMEMBER 3" DELETE "/api/admin/council/%CM3%" admin.txt -

REM ==================================================================
echo.
echo === CLEANUP AND RESTORE ===
call :sweep
if exist "%STASH%" (
  set /a FAIL+=1
  echo [FAIL] Restore - the council in office could not be put back, see %STASH%
)
curl -s -o after.json -b admin.txt -c admin.txt "%BASE%%CT%"
curl -s -o council-after.json -b admin.txt -c admin.txt "%BASE%/api/admin/council"
call :samelist "Restore - every term exactly as before the test"
call :samecouncil "Restore - the council members exactly as before the test"

call :http 204 "Logout Admin" POST "/api/auth/logout" admin.txt -
call :http 204 "Logout Editor" POST "/api/auth/logout" editor.txt -

:end
echo.
echo ==================================================
echo   COUNCIL TERMS RESULT: %PASS% passed, %FAIL% failed
echo ==================================================
popd
rmdir /s /q "%WORK%" 2>nul
endlocal
exit /b

REM ==================================================================
REM  Setup and cleanup helpers
REM ==================================================================

:account
REM reads set "NAME=value" from discover-tests.cmd into NAME, without printing it
set "%~1="
for /f "usebackq delims=" %%v in (`powershell -NoProfile -Command "$m = Select-String -Path '%ACCOUNTS%' -Pattern '^set .%~1=(.+).$' | Select-Object -First 1; if ($m) { $m.Matches[0].Groups[1].Value }"`) do set "%~1=%%v"
exit /b

:countterms
set "TERMS=?"
for /f "usebackq delims=" %%n in (`powershell -NoProfile -Command "try { @(Get-Content -Raw -Encoding UTF8 %~1 | ConvertFrom-Json | ForEach-Object { $_ }).Count } catch { 'invalid' }"`) do set "TERMS=%%n"
exit /b

:stashopen
REM saves the council in office that is not a test term, then closes it for the test
curl -s -o list.json -b admin.txt -c admin.txt "%BASE%%CT%"
set "SID="
for /f "usebackq delims=" %%i in (`powershell -NoProfile -Command "$o = @(Get-Content -Raw -Encoding UTF8 list.json | ConvertFrom-Json | ForEach-Object { $_ }) | Where-Object { $_.endYear -eq $null -and -not $_.isCommittee -and $_.presidentAr -notlike '*TESTTERM*' } | Select-Object -First 1; if ($o) { [IO.File]::WriteAllText('%STASH%', ($o | ConvertTo-Json -Compress -Depth 6)); $o.id }"`) do set "SID=%%i"
if "%SID%"=="" (
  echo   there is no council in office: nothing to save
  exit /b
)
echo   saved the council in office %SID% to %STASH%
powershell -NoProfile -Command "$b = Get-Content -Raw -Encoding UTF8 '%STASH%' | ConvertFrom-Json; $o = [ordered]@{ startYear = $b.startYear; endYear = $b.startYear; isCommittee = $false; presidentAr = $b.presidentAr; presidentEn = $b.presidentEn; noteAr = $b.noteAr; noteEn = $b.noteEn; achievements = @($b.achievements); members = @($b.members); version = $b.version }; [IO.File]::WriteAllText((Join-Path (Get-Location) 'stash-close.json'), ($o | ConvertTo-Json -Compress -Depth 6))"
call :http 200 "Setup - close the council in office for the test" PUT "%CT%/%SID%" admin.txt stash-close.json
exit /b

:restorestash
REM puts the saved council in office back: open again, same texts and lists
set "SID="
for /f "usebackq delims=" %%i in (`powershell -NoProfile -Command "(Get-Content -Raw -Encoding UTF8 '%STASH%' | ConvertFrom-Json).id"`) do set "SID=%%i"
if "%SID%"=="" (
  echo   restore: the saved file is unreadable, kept at %STASH%
  exit /b
)
call :getver "%CT%/%SID%" admin.txt
if "%VER%"=="null" (
  echo   restore: the saved council %SID% no longer exists, nothing to put back
  del "%STASH%"
  exit /b
)
powershell -NoProfile -Command "$b = Get-Content -Raw -Encoding UTF8 '%STASH%' | ConvertFrom-Json; $o = [ordered]@{ startYear = $b.startYear; endYear = $b.endYear; isCommittee = $b.isCommittee; presidentAr = $b.presidentAr; presidentEn = $b.presidentEn; noteAr = $b.noteAr; noteEn = $b.noteEn; achievements = @($b.achievements); members = @($b.members); version = %VER% }; [IO.File]::WriteAllText((Join-Path (Get-Location) 'stash-restore.json'), ($o | ConvertTo-Json -Compress -Depth 6))"
call :http 200 "Restore - the council in office is open again" PUT "%CT%/%SID%" admin.txt stash-restore.json
if "%CODE%"=="200" del "%STASH%"
exit /b

:sweep
REM deletes every TESTTERM term and TESTMEMBER council member, then restores
REM the saved council in office; only the restore is counted
curl -s -o sweep.json -b admin.txt -c admin.txt "%BASE%%CT%"
for /f "usebackq delims=" %%i in (`powershell -NoProfile -Command "try { Get-Content -Raw -Encoding UTF8 sweep.json | ConvertFrom-Json | ForEach-Object { $_ } | Where-Object { $_.presidentAr -like '*TESTTERM*' } | ForEach-Object { $_.id } } catch { }"`) do (
  echo   cleanup: deleting test term %%i
  curl -s -o nul -X DELETE -b admin.txt -c admin.txt "%BASE%%CT%/%%i"
)
curl -s -o sweep.json -b admin.txt -c admin.txt "%BASE%/api/admin/council"
for /f "usebackq delims=" %%i in (`powershell -NoProfile -Command "try { Get-Content -Raw -Encoding UTF8 sweep.json | ConvertFrom-Json | ForEach-Object { $_ } | Where-Object { $_.nameAr -like '*TESTMEMBER*' } | ForEach-Object { $_.id } } catch { }"`) do (
  echo   cleanup: deleting test council member %%i
  curl -s -o nul -X DELETE -b admin.txt -c admin.txt "%BASE%/api/admin/council/%%i"
)
if exist "%STASH%" call :restorestash
exit /b

:samelist
REM every term of before.json and after.json: same values and lists
set "VAL="
for /f "usebackq delims=" %%v in (`powershell -NoProfile -Command "$f = { param($p) @(Get-Content -Raw -Encoding UTF8 $p | ConvertFrom-Json | ForEach-Object { $_ }) | Select-Object id,startYear,endYear,isCommittee,presidentAr,presidentEn,noteAr,noteEn,isPublished,achievements,members | ConvertTo-Json -Depth 6 -Compress }; [string](& $f 'before.json') -eq [string](& $f 'after.json')"`) do set "VAL=%%v"
call :verdict2 "%~1"
exit /b

:samecouncil
set "VAL="
for /f "usebackq delims=" %%v in (`powershell -NoProfile -Command "$f = { param($p) @(Get-Content -Raw -Encoding UTF8 $p | ConvertFrom-Json | ForEach-Object { $_ }) | Select-Object id,nameAr,nameEn,positionAr,positionEn,displayOrder,isActive | ConvertTo-Json -Depth 3 -Compress }; [string](& $f 'council-before.json') -eq [string](& $f 'council-after.json')"`) do set "VAL=%%v"
call :verdict2 "%~1"
exit /b

:verdict2
if /i "%VAL%"=="True" (
  set /a PASS+=1
  echo [PASS] %~1
) else (
  set /a FAIL+=1
  echo [FAIL] %~1  -- got %VAL%
)
exit /b

:dbcount
REM %1 table  %2 term id  %3 expected rows  %4 name
set "N=?"
for /f "usebackq" %%n in (`docker exec bshatfine-db psql -U bshatfine_user -d bshatfine -t -A -c "SELECT count(*) FROM \"%~1\" WHERE \"CouncilTermId\" = '%~2';"`) do set "N=%%n"
if "%N%"=="%~3" (
  set /a PASS+=1
  echo [PASS] %~4
) else (
  set /a FAIL+=1
  echo [FAIL] %~4  -- expected %~3, got %N%
)
exit /b

REM ==================================================================
REM  Helpers - same as discover-tests.cmd; :http waits and tries again
REM  after a 429 from the 120 per minute admin limit
REM ==================================================================

:http
REM %1 expected  %2 name  %3 method  %4 path  %5 cookie jar or -  %6 json body file or -
set "TRIES=0"
:http_again
set "CODE=000"
set "ARGS=-s -o out.json -D hdr.txt -w %%{http_code} -X %~3"
if not "%~5"=="-" set "ARGS=%ARGS% -b %~5 -c %~5"
if not "%~6"=="-" set "ARGS=%ARGS% -H "Content-Type: application/json" --data-binary @%~6"
for /f "usebackq" %%c in (`curl %ARGS% "%BASE%%~4"`) do set "CODE=%%c"
if "%CODE%"=="429" if not "%~1"=="429" if %TRIES% LSS 2 (
  set /a TRIES+=1
  echo   ...rate limit, waiting 61 seconds
  timeout /t 61 /nobreak >nul
  goto :http_again
)
call :verdict "%~1" "%~2" ""
exit /b

:origin
REM %1 expected  %2 name  %3 Origin header  %4 method  %5 path  %6 json body file   always as the test Admin
set "CODE=000"
for /f "usebackq" %%c in (`curl -s -o out.json -D hdr.txt -w "%%{http_code}" -X %~4 -b admin.txt -c admin.txt -H "Origin: %~3" -H "Content-Type: application/json" --data-binary @%~6 "%BASE%%~5"`) do set "CODE=%%c"
call :verdict "%~1" "%~2" ""
exit /b

:getver
set "VER=null"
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
REM %1 expression on out.json  %2 body file  %3 field of the body file  %4 name   equal, compared inside PowerShell
call :check "%~1 -eq (Get-Content -Raw -Encoding UTF8 %~2 | ConvertFrom-Json).%~3" "True" "%~4"
exit /b

:samepub
REM %1 term id  %2 field of that term in the public list in out.json  %3 body file  %4 field of the body file  %5 name
call :same ".Where({ $_.id -eq '%~1' })[0].%~2" "%~3" "%~4" "%~5"
exit /b

:has
REM %1 term id  %2 how many times it should be in the list in out.json  %3 name
call :check " | ForEach-Object { $_ } | Where-Object { $_.id -eq '%~1' } | Measure-Object | Select-Object -ExpandProperty Count" "%~2" "%~3"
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
