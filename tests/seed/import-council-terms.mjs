// Bshatfine - import the municipal history (council terms) shown on the
// Municipality page, and publish it.
//
//   node tests/seed/import-council-terms.mjs --dry-run   show what would be created, send nothing
//   node tests/seed/import-council-terms.mjs             create and publish what is not created yet
//   node tests/seed/import-council-terms.mjs --cleanup   delete every term this script created
//   add --local to any of these to use the local dev API instead of staging
//
// A manifest (council-terms-manifest.json, or council-terms-manifest-local.json
// with --local) keeps the id of every term created, as soon as it exists, so a
// re-run only adds what is missing and --cleanup finds everything. A term that
// already exists on the server but is not in the manifest (same start year,
// kind and Arabic president, typed in the admin for example) is left alone and
// not duplicated. The council in office (no end year) is skipped when another
// council in office already exists: the API allows only one.
//
// Staging: logs in as the staging Editor from the environment variables
// STAGING_EDITOR_EMAIL and STAGING_EDITOR_PASSWORD (never printed or saved).
// --local: logs in as the local test Admin. Its password is read from
// tests/api/news-photos-tests.cmd (like the local API tests), or from
// LOCAL_ADMIN_PASSWORD if set; never printed or saved.
// Plain Node 18+, no packages needed.
//
// The script talks to the API directly, so the site's cached copy of the
// Municipality page is not cleared by it: the terms show there within about a
// minute (the page's own refresh), not at once.
//
// Members of the past terms are empty for now: they are added in the admin
// (Municipal history). The council in office has no members on purpose: the
// public page then shows the members of the council table.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LOCAL = process.argv.includes("--local");
const SITE = LOCAL ? "http://localhost:5246" : "https://bshatfine.vercel.app";
const ORIGIN = LOCAL ? "http://localhost:3000" : SITE;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST = path.join(HERE, LOCAL ? "council-terms-manifest-local.json" : "council-terms-manifest.json");
const MODE = process.argv.includes("--cleanup") ? "cleanup"
           : process.argv.includes("--dry-run") ? "dry-run" : "import";
const CT = "/api/admin/council-terms";

// ---------------------------------------------------------------- the terms
// The Arabic is exactly as supplied by the municipality.
// REVIEW BEFORE PUBLISHING: every English text below (names and achievements)
// is a translation / transliteration made for this import; have it checked by
// the municipality. "د." = "Dr.", "م." = "Eng.". Family names are spelled as in
// the mukhtars timeline (src/config/mukhtars.ts): Daou, Jaafar, Fayyad.
const a = (textAr, textEn) => ({ textAr, textEn });

const TERMS = [
  {
    startYear: 1963, endYear: 1998, isCommittee: false,
    presidentAr: "فؤاد أحمد جعفر", presidentEn: "Fouad Ahmad Jaafar",
    noteAr: "أول مجلس بلدي منتخب (30 حزيران 1963). بقي قائماً حتى 1998 بسبب تمديد ولاية المجالس البلدية خلال الحرب.",
    noteEn: "The first elected municipal council (30 June 1963). It remained in office until 1998 because the mandates of municipal councils were extended during the war.",
    achievements: [
      a("أول شرطي بلدي", "The first municipal policeman"),
      a("مدافن عامة للبلدة (1965)", "A public cemetery for the village (1965)"),
      a("لوحات مداخل البلدة", "Signs at the village entrances"),
      a("حملة تلقيح ضد الكوليرا", "A vaccination campaign against cholera"),
    ],
  },
  {
    startYear: 1975, endYear: 1990, isCommittee: true,
    presidentAr: "اللجان الشعبية", presidentEn: "The Popular Committees",
    noteAr: "عملت إلى جانب المجلس البلدي خلال سنوات الحرب.",
    noteEn: "They worked alongside the municipal council during the war years.",
    achievements: [
      a("توزيع الإعاشة", "Distribution of food rations"),
      a("تأهيل خزان البلدة", "Restoration of the village water reservoir"),
      a("جدران دعم", "Retaining walls"),
      a("سيارة لدفن الموتى", "A hearse for funerals"),
    ],
  },
  {
    startYear: 1998, endYear: 2004, isCommittee: false,
    presidentAr: "نبيه ضو", presidentEn: "Nabih Daou",
    achievements: [
      a("بدء بناء بيت البلدة في «الحد»", "Construction of the Municipal House begun in “al-Hadd”"),
      a("الصرف الصحي", "The sewerage network"),
      a("طريق الجزيرة", "Al-Jazira road"),
      a("تقليد ضيافة عيد الأضحى في الساحة", "The tradition of Eid al-Adha hospitality in the square"),
    ],
  },
  {
    startYear: 2004, endYear: 2010, isCommittee: false,
    presidentAr: "م. خالد حسن فياض", presidentEn: "Eng. Khaled Hassan Fayyad",
    achievements: [
      a("مركز الدفاع المدني (2004) ومبناه الدائم", "The Civil Defence centre (2004) and its permanent building"),
      a("توسيع الطرق", "Road widening"),
      a("جدران من الحجر الطبيعي", "Natural stone walls"),
      a("المنحوتة عند مدخل البلدة", "The sculpture at the village entrance"),
    ],
  },
  {
    startYear: 2010, endYear: 2016, isCommittee: false,
    presidentAr: "د. فؤاد سليمان جعفر", presidentEn: "Dr. Fouad Suleiman Jaafar",
    achievements: [
      a("الملعب الرياضي (2012)", "The sports ground (2012)"),
      a("مركز لرصد الحرائق وفريق إطفاء متطوع", "A fire watch centre and a volunteer firefighting team"),
      a("مشروع «بلدي» للسياحة البيئية", "The “Baladi” ecotourism project"),
      a("مخطط تصنيف الأراضي", "The land zoning plan"),
    ],
  },
  {
    startYear: 2016, endYear: 2025, isCommittee: false,
    presidentAr: "رامي نبيه ضو", presidentEn: "Rami Nabih Daou",
    achievements: [
      a("موقف سيارات في الساحة", "A car park in the square"),
      a("كاميرات مراقبة", "Security cameras"),
      a("حجر أساس المستوصف", "The foundation stone of the dispensary"),
      a("المهرجانات الصيفية", "The summer festivals"),
      a("إنارة ومداخل البلدة", "Street lighting and the village entrances"),
    ],
  },
  {
    // The council in office: no end year, no achievements yet, no members (the
    // public page shows the council table).
    startYear: 2025, endYear: null, isCommittee: false,
    presidentAr: "مكرم فياض", presidentEn: "Moukarram Fayyad",
    achievements: [],
  },
].map((t) => ({ noteAr: null, noteEn: null, members: [], ...t }));

const REMINDER = "Confirm the 2025 president's name and add achievements in the admin.";
const keyOf = (t) => `${t.startYear}|${t.isCommittee ? "committee" : "council"}`;
const labelOf = (t) =>
  `${t.startYear}–${t.endYear ?? "today"}${t.isCommittee ? " (committee)" : ""} ${t.presidentAr} / ${t.presidentEn}`;

// ---------------------------------------------------------------- HTTP
const GAP_MS = 700; // between requests (admin limit is 120/min)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let cookie = "";

async function api(method, url, { json, quiet } = {}) {
  for (let attempt = 1; attempt <= 15; attempt++) {
    await sleep(GAP_MS);
    const headers = { Origin: ORIGIN, Accept: "application/json" };
    if (cookie) headers.Cookie = cookie;
    let body;
    if (json !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(json); }

    let res;
    try {
      res = await fetch(SITE + url, { method, headers, body, redirect: "manual" });
    } catch {
      console.log(`  ...network error, the API may be waking up (try ${attempt})`);
      await sleep(5000);
      continue;
    }

    const setCookies = typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
    if (setCookies.length) {
      const jar = new Map(cookie.split("; ").filter(Boolean).map((c) => [c.split("=")[0], c]));
      for (const sc of setCookies) { const pair = sc.split(";")[0]; jar.set(pair.split("=")[0], pair); }
      cookie = [...jar.values()].join("; ");
    }

    if (res.status === 429) {
      const wait = Number(res.headers.get("retry-after") || 30);
      console.log(`  ...rate limit, waiting ${wait} s`);
      await sleep((wait + 1) * 1000);
      continue;
    }
    if ([502, 503, 504].includes(res.status)) {
      console.log(`  ...${res.status}, the API may be waking up (try ${attempt})`);
      await sleep(6000);
      continue;
    }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!res.ok && !quiet) {
      const detail = data && typeof data === "object" ? (data.detail || data.title || JSON.stringify(data.errors || data)) : text;
      console.log(`  ! ${method} ${url} -> ${res.status} ${String(detail).slice(0, 300)}`);
    }
    return { status: res.status, ok: res.ok, data };
  }
  throw new Error(`Gave up on ${method} ${url}`);
}

// ---------------------------------------------------------------- manifest
const readManifest = () => (fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, "utf8")) : { items: [] });
const saveManifest = (m) => fs.writeFileSync(MANIFEST, JSON.stringify(m, null, 2));

// ---------------------------------------------------------------- login / logout
const LOCAL_ADMIN_EMAIL = "alaafayyadp1+admintest@gmail.com";
const LOCAL_TESTS_CMD = path.join(HERE, "..", "api", "news-photos-tests.cmd");

function localAdminPassword() {
  if (process.env.LOCAL_ADMIN_PASSWORD) return process.env.LOCAL_ADMIN_PASSWORD;
  try {
    const m = /^set "ADMIN_PASS=(.+)"\s*$/m.exec(fs.readFileSync(LOCAL_TESTS_CMD, "utf8"));
    if (m) return m[1];
  } catch { /* reported below */ }
  return null;
}

async function login() {
  const email = LOCAL ? LOCAL_ADMIN_EMAIL : process.env.STAGING_EDITOR_EMAIL;
  const password = LOCAL ? localAdminPassword() : process.env.STAGING_EDITOR_PASSWORD;
  if (!email || !password) {
    console.log(LOCAL
      ? `No password for the local test Admin: set LOCAL_ADMIN_PASSWORD, or keep ADMIN_PASS in ${LOCAL_TESTS_CMD}.`
      : "Set STAGING_EDITOR_EMAIL and STAGING_EDITOR_PASSWORD first.");
    process.exit(1);
  }
  console.log("Waking the API up...");
  for (let i = 0; i < 12; i++) {
    const r = await api("GET", "/api/council-terms?lang=ar", { quiet: true });
    if (r.ok) break;
    await sleep(5000);
  }
  const r = await api("POST", "/api/auth/login", { json: { email, password } });
  if (!r.ok) { console.log(`Login failed. Is the ${LOCAL ? "local test Admin" : "staging"} account enabled and the password right?`); process.exit(1); }
  if (r.data?.requiresTwoFactor) { console.log("This account needs 2FA; use an account without it."); process.exit(1); }
  console.log(`Logged in (${LOCAL ? "LOCAL test Admin, " : ""}${SITE}).\n`);
}
const logout = () => api("POST", "/api/auth/logout", { quiet: true });

// ---------------------------------------------------------------- import
const body = (t) => ({
  startYear: t.startYear, endYear: t.endYear, isCommittee: t.isCommittee,
  presidentAr: t.presidentAr, presidentEn: t.presidentEn,
  noteAr: t.noteAr, noteEn: t.noteEn,
  achievements: t.achievements, members: t.members,
});

async function importTerms() {
  const manifest = readManifest();
  const done = new Set(manifest.items.map((i) => i.key));
  const plan = TERMS.filter((t) => !done.has(keyOf(t)));

  console.log(`Plan: ${plan.length} of ${TERMS.length} terms to create and publish` +
    (done.size ? ` (${done.size} already in ${path.basename(MANIFEST)})` : ""));
  for (const t of plan) {
    console.log(`  ${labelOf(t)}`);
    if (t.noteAr) console.log(`      note: ${t.noteAr}`);
    t.achievements.forEach((x, i) => console.log(`      ${i === 0 ? "highlight" : "        -"}: ${x.textAr} / ${x.textEn}`));
    if (!t.achievements.length) console.log("      (no achievements)");
    console.log(t.endYear === null && !t.isCommittee
      ? "      members: none saved, the public page shows the council table"
      : "      members: none for now, to be added in the admin");
  }
  if (MODE === "dry-run") {
    console.log("\nDry run: nothing was sent.");
    console.log(`Reminder: ${REMINDER}`);
    return;
  }
  if (!plan.length) { console.log("Nothing missing: every term is already created."); console.log(`Reminder: ${REMINDER}`); return; }

  await login();
  if (!manifest.site) { manifest.site = SITE; manifest.createdAt = new Date().toISOString(); }
  saveManifest(manifest);

  // What is on the server already, to never create a duplicate.
  const existing = await api("GET", CT);
  if (!existing.ok || !Array.isArray(existing.data)) { await logout(); console.log("Could not read the existing terms: nothing was created."); process.exit(1); }
  const server = existing.data;

  let created = 0, skipped = 0, failed = 0;
  for (const t of plan) {
    console.log(labelOf(t));
    const same = server.find((s) => s.startYear === t.startYear && s.isCommittee === t.isCommittee && s.presidentAr === t.presidentAr);
    if (same) { skipped++; console.log(`  skipped: this term already exists (${same.id}), not created by this script\n`); continue; }
    if (t.endYear === null && !t.isCommittee) {
      const open = server.find((s) => s.endYear === null && !s.isCommittee);
      if (open) {
        skipped++;
        console.log(`  skipped: another council is already in office (${open.startYear}, ${open.presidentAr}).`);
        console.log("  Close it in the admin, or use \"Start a new council term\" there, then run again.\n");
        continue;
      }
    }
    const r = await api("POST", CT, { json: body(t) });
    if (!r.ok || !r.data?.id) { failed++; console.log("  FAILED to create\n"); continue; }
    manifest.items.push({ key: keyOf(t), id: r.data.id, title: `${t.startYear} ${t.presidentEn}` });
    saveManifest(manifest);
    server.push(r.data);
    const pub = await api("POST", `${CT}/${r.data.id}/publish`);
    if (pub.ok) { created++; console.log(`  created and published (${r.data.id}), ${r.data.achievements.length} achievements\n`); }
    else { failed++; console.log("  created but NOT published\n"); }
  }
  await logout();
  console.log(`Done: ${created} created and published, ${skipped} skipped, ${failed} failed. Manifest: ${MANIFEST}`);
  console.log("The Municipality page shows them within about a minute (its cache is not cleared by this script).");
  console.log(`To remove them later: node tests/seed/import-council-terms.mjs --cleanup${LOCAL ? " --local" : ""}`);
  console.log(`\nReminder: ${REMINDER}`);
  if (failed) process.exit(1);
}

// ---------------------------------------------------------------- cleanup
async function cleanup() {
  const m = readManifest();
  if (!m.items.length) { console.log("Nothing to clean up."); return; }
  await login();
  const left = [];
  for (const it of m.items) {
    const d = await api("DELETE", `${CT}/${it.id}`, { quiet: true }); // its achievements and members go with it
    const done = d.ok || d.status === 404;
    console.log(`${done ? "removed " : "FAILED  "} ${it.title ?? it.id}`);
    if (!done) left.push(it);
  }
  await logout();
  if (left.length) { m.items = left; saveManifest(m); console.log(`${left.length} term(s) left in the manifest, run --cleanup again.`); }
  else { fs.unlinkSync(MANIFEST); console.log("Every imported term was removed."); }
}

(MODE === "cleanup" ? cleanup() : importTerms()).catch((e) => { console.error(e.message); process.exit(1); });
