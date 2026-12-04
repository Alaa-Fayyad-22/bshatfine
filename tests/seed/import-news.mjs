// Bshatfine - import Facebook posts (Excel export saved as CSV UTF-8) as news on STAGING.
//
//   node tests/seed/import-news.mjs <file.csv> --dry-run   show what would be imported, send nothing
//   node tests/seed/import-news.mjs <file.csv>             import and publish (Arabic only)
//   add  --photos <folder>  to upload each article's photos too (before it is published)
//   each uploaded photo is moved into <folder>\uploaded right after its upload, so the folder keeps
//   only the photos still to do (add --keep-uploaded to leave them where they are)
//   add  --only-with-photos to skip (not import) rows that have no photo in the folder
//   add  --shift-after N    when the photo numbers above N are one too high ("news 10" belongs to row 9)
//   add  --shift-until M    to stop that shift after photo number M (higher numbers keep their own row)
//   add  --shift-up-from N  photo numbers N and above go one row HIGHER ("news 41" -> row 42)
//   add  --map F:R          photo file number F (with its letters) goes to row R, e.g. --map 40:41
//   add  --redo-from R      to replace the photos of articles already imported from row R on
//                           (an article left without photos stays published)
//   with --dry-run and --photos, also writes tests/seed/photo-check.html: every article title next to
//   the photos that would be attached to it. Open it in a browser and check before importing.
//   node tests/seed/import-news.mjs --photos <folder> --tidy   only move photos already uploaded
//                                                             (as recorded in import-manifest.json)
//
// Photo file names: "news <row>.jpg" or "news <row> <letter>.jpg", where <row> is the row number in
// the CSV without the header (row 1 = the first data line). The letters set the order:
// "news 3 a" is the first photo (the cover), then "news 3 b", ... A file without a letter comes first.
// Files that don't follow this pattern are listed and skipped.
//
// - Imports only rows whose "Website category" is News and whose "Title" (the post text) is not empty.
// - Can be run again: posts already imported (by Post ID) are skipped.
// - Writes tests/seed/import-news.sql for the Neon SQL Editor. Run it once after the import:
//     * deletes the sample news created by seed-staging.mjs (and their cover photos)
//     * sets every imported article's date to the original Facebook date (Beirut time)
//
// Logs in as the staging Editor from STAGING_EDITOR_EMAIL / STAGING_EDITOR_PASSWORD (never printed or saved).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const SITE = "https://bshatfine.vercel.app";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST = path.join(HERE, "import-manifest.json");
const SEED_MANIFEST = path.join(HERE, "seed-manifest.json");
const SQL_OUT = path.join(HERE, "import-news.sql");
const DRY = process.argv.includes("--dry-run");
const ARGS = process.argv.slice(2);
const VALUE_FLAGS = ["--photos", "--shift-after", "--shift-until", "--redo-from", "--map", "--shift-up-from"]; // flags followed by a value
const PHOTOS_DIR = ARGS.includes("--photos") ? ARGS[ARGS.indexOf("--photos") + 1] : null;
const CSV_PATH = ARGS.find((a, i) => !a.startsWith("--") && !VALUE_FLAGS.includes(ARGS[i - 1]));
const MOVE_UPLOADED = !ARGS.includes("--keep-uploaded");
const TIDY = ARGS.includes("--tidy");
const ONLY_WITH_PHOTOS = ARGS.includes("--only-with-photos"); // skip rows that have no photo file
// --shift-after N: photo numbers above N belong to the row one lower ("news 10" -> row 9, ...)
const SHIFT_AFTER = ARGS.includes("--shift-after") ? Number(ARGS[ARGS.indexOf("--shift-after") + 1]) : null;
// --shift-until M: ...but only up to photo number M ("news M+1" and above keep their own number)
const SHIFT_UNTIL = ARGS.includes("--shift-until") ? Number(ARGS[ARGS.indexOf("--shift-until") + 1]) : null;
// --redo-from R: articles already imported from row R on get their photos replaced (deleted, then
// uploaded again with the current matching). Also looks in <folder>\uploaded for the files.
const REDO_FROM = ARGS.includes("--redo-from") ? Number(ARGS[ARGS.indexOf("--redo-from") + 1]) : null;
// --shift-up-from N: photo numbers N and above belong to the row one HIGHER ("news 41" -> row 42, ...)
const SHIFT_UP_FROM = ARGS.includes("--shift-up-from") ? Number(ARGS[ARGS.indexOf("--shift-up-from") + 1]) : null;
// --map F:R[,F:R...]: photo file number F goes to row R (overrides the shift for that number only)
const PHOTO_MAP = new Map((ARGS.includes("--map") ? ARGS[ARGS.indexOf("--map") + 1] : "")
  .split(",").filter(Boolean).map((pair) => pair.split(":").map(Number)));
const GAP_MS = 700;
const UPLOAD_GAP_MS = 4000;          // uploads are limited to 20 per minute
const MAX_UPLOAD_BYTES = 4_300_000;  // the website refuses bodies over 4.5 MB
const TITLE_MAX = 120;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let cookie = "";

// ---------------------------------------------------------------- CSV (quotes, line breaks inside quotes, , ; or tab)
function parseCsv(text) {
  text = text.replace(/^﻿/, "");
  const firstLine = text.slice(0, text.search(/\r?\n/) >>> 0);
  const delim = ["\t", ";", ","].map((d) => [d, firstLine.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = ""; rows.push(row); row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const header = rows.shift().map((h) => h.trim().toLowerCase());
  return rows.filter((r) => r.some((v) => v.trim())).map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? "").trim()])));
}

// ---------------------------------------------------------------- title and date
function makeTitle(text) {
  const lines = text.split(/\r?\n/).map((s) => s.replace(/#/g, "").replace(/\s+/g, " ").trim()).filter((s) => /\p{L}/u.test(s));
  let t = lines[0] ?? "";
  if (t.length > TITLE_MAX) {
    const cut = t.slice(0, TITLE_MAX);
    const stop = Math.max(...[".", "!", "؟", "?"].map((p) => cut.lastIndexOf(p)));
    const comma = Math.max(cut.lastIndexOf("،"), cut.lastIndexOf(","));
    t = stop >= 40 ? cut.slice(0, stop + 1)          // end of a sentence
      : comma >= 50 ? cut.slice(0, comma)            // end of a clause
      : cut.slice(0, cut.lastIndexOf(" ")) + "…";    // end of a word
  }
  return t.replace(/^[^\p{L}\p{N}«"(]+/u, "").replace(/[\s،,:؛\-–]+$/u, "").trim();
}

function toIsoLocal(date, time) {
  let y, m, d;
  let mt = date.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (mt) [, y, m, d] = mt;
  else if ((mt = date.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) {
    // Excel slash dates: assume month/day unless the first number cannot be a month
    [, m, d, y] = mt;
    if (Number(m) > 12) [m, d] = [d, m];
  } else return null;
  const tm = (time || "0:00").match(/^(\d{1,2}):(\d{2})/) ?? [null, "0", "00"];
  const p = (n) => String(n).padStart(2, "0");
  return `${y}-${p(m)}-${p(d)} ${p(tm[1])}:${tm[2]}`;
}

// ---------------------------------------------------------------- HTTP (same as seed-staging.mjs)
async function api(method, url, { json, form, quiet } = {}) {
  for (let attempt = 1; attempt <= 15; attempt++) {
    await sleep(GAP_MS);
    const headers = { Origin: SITE, Accept: "application/json" };
    if (cookie) headers.Cookie = cookie;
    let body;
    if (json !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(json); }
    if (form) body = form;
    let res;
    try { res = await fetch(SITE + url, { method, headers, body, redirect: "manual" }); }
    catch { console.log(`  ...network error, the API may be waking up (try ${attempt})`); await sleep(5000); continue; }
    const setCookies = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
    if (setCookies.length) {
      const jar = new Map(cookie.split("; ").filter(Boolean).map((c) => [c.split("=")[0], c]));
      for (const sc of setCookies) { const pair = sc.split(";")[0]; jar.set(pair.split("=")[0], pair); }
      cookie = [...jar.values()].join("; ");
    }
    if (res.status === 429) { const w = Number(res.headers.get("retry-after") || 30); console.log(`  ...rate limit, waiting ${w} s`); await sleep((w + 1) * 1000); continue; }
    if ([502, 503, 504].includes(res.status)) { console.log(`  ...${res.status}, the API may be waking up (try ${attempt})`); await sleep(6000); continue; }
    const text = await res.text();
    let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!res.ok && !quiet) {
      const detail = data && typeof data === "object" ? (data.detail || data.title || JSON.stringify(data.errors || data)) : text;
      console.log(`  ! ${method} ${url} -> ${res.status} ${String(detail).slice(0, 300)}`);
    }
    return { status: res.status, ok: res.ok, data };
  }
  throw new Error(`Gave up on ${method} ${url}`);
}

async function login() {
  const email = process.env.STAGING_EDITOR_EMAIL, password = process.env.STAGING_EDITOR_PASSWORD;
  if (!email || !password) { console.log("Set STAGING_EDITOR_EMAIL and STAGING_EDITOR_PASSWORD first."); process.exit(1); }
  console.log("Waking the API up...");
  for (let i = 0; i < 12; i++) { if ((await api("GET", "/api/news?lang=ar", { quiet: true })).ok) break; await sleep(5000); }
  const r = await api("POST", "/api/auth/login", { json: { email, password } });
  if (!r.ok) { console.log("Login failed. Is the staging account enabled and the password right?"); process.exit(1); }
  console.log("Logged in.\n");
}

// ---------------------------------------------------------------- SQL file
const sqlText = (s) => `'${String(s).replace(/'/g, "''")}'`;
function writeSql(imported) {
  const seed = fs.existsSync(SEED_MANIFEST) ? JSON.parse(fs.readFileSync(SEED_MANIFEST, "utf8")) : { items: [] };
  const sampleIds = seed.items.filter((i) => i.type === "news").map((i) => sqlText(i.id));
  const lines = ["-- Generated by import-news.mjs. Run once in the Neon SQL Editor (main branch).", "BEGIN;", ""];
  if (sampleIds.length) {
    lines.push("-- 1. remove the sample news and their cover photos",
      `DELETE FROM "StoredFiles" WHERE "Id"::text IN (SELECT "CoverImagePath" FROM "News" WHERE "Id"::text IN (${sampleIds.join(", ")}) AND "CoverImagePath" IS NOT NULL);`,
      `DELETE FROM "News" WHERE "Id"::text IN (${sampleIds.join(", ")});`, "");
  }
  lines.push("-- 2. original Facebook dates (Beirut time)");
  for (const it of imported) if (it.localTime)
    lines.push(`UPDATE "News" SET "PublishedAt" = (TIMESTAMP ${sqlText(it.localTime)} AT TIME ZONE 'Asia/Beirut') WHERE "Id"::text = ${sqlText(it.id)};`);
  lines.push("", "COMMIT;", "",
    `SELECT count(*) AS news_total, min("PublishedAt") AS oldest, max("PublishedAt") AS newest FROM "News";`);
  fs.writeFileSync(SQL_OUT, lines.join("\n") + "\n");
}


// ---------------------------------------------------------------- photos
function imageType(buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 4).toString("hex") === "89504e47") return "image/png";
  if (buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return "image/webp";
  return null;
}

// Returns { byRow: Map(row -> [{name, path}]), skipped: [names] }
function scanPhotos(dir) {
  const byRow = new Map(), skipped = [];
  const dirs = [dir];
  if (REDO_FROM !== null && fs.existsSync(path.join(dir, "uploaded"))) dirs.push(path.join(dir, "uploaded"));
  const entries = dirs.flatMap((d) => fs.readdirSync(d).sort().map((name) => ({ name, full: path.join(d, name) })));
  for (const { name, full } of entries) {
    if (!fs.statSync(full).isFile()) continue;
    const base = name.replace(/\.[a-z0-9]+$/i, "");
    const m = base.match(/^news\s*0*(\d+)\s*(.*)$/i);
    if (!m) { skipped.push(`${name} (name doesn't start with "news <number>")`); continue; }
    const head = fs.readFileSync(full).subarray(0, 16);
    if (!imageType(head)) { skipped.push(`${name} (not a JPG, PNG or WebP image)`); continue; }
    const num = Number(m[1]);
    let row = num;
    if (SHIFT_AFTER !== null && row > SHIFT_AFTER && (SHIFT_UNTIL === null || row <= SHIFT_UNTIL))
      row -= 1; // numbering was one too high in this range
    if (SHIFT_UP_FROM !== null && num >= SHIFT_UP_FROM) row += 1; // numbering was one too low from here
    if (PHOTO_MAP.has(num)) row = PHOTO_MAP.get(num); // explicit exception
    const order = m[2].trim().toLowerCase();
    if (!byRow.has(row)) byRow.set(row, []);
    byRow.get(row).push({ name, path: full, order, num });
  }
  for (const list of byRow.values())
    list.sort((a, b) => a.num - b.num ||
      (a.order === b.order ? 0 : a.order === "" ? -1 : b.order === "" ? 1 : a.order.localeCompare(b.order, "en", { numeric: true })));
  return { byRow, skipped };
}

let sharp = null;
try { sharp = createRequire(path.join(HERE, "..", "..", "frontend", "package.json"))("sharp"); } catch { /* optional */ }

async function photoBytes(file) {
  let buf = fs.readFileSync(file.path);
  if (buf.length <= MAX_UPLOAD_BYTES) return { buf, type: imageType(buf) };
  if (!sharp) return null;
  buf = await sharp(buf).rotate().resize(2560, 2560, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
  return buf.length <= MAX_UPLOAD_BYTES ? { buf, type: "image/jpeg" } : null;
}

let lastUpload = 0;
async function uploadPhoto(newsId, file) {
  const data = await photoBytes(file);
  if (!data) { console.log(`  ! ${file.name}: over 4.5 MB and can't be shrunk here - skipped`); return false; }
  const wait = lastUpload + UPLOAD_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastUpload = Date.now();
  const form = new FormData();
  form.append("file", new Blob([data.buf], { type: data.type }), file.name);
  const r = await api("POST", `/api/admin/news/${newsId}/photos`, { form });
  if (!r.ok) console.log(`  ! ${file.name}: upload failed`);
  return r.ok;
}

// Move an uploaded photo into <folder>\uploaded (never deleted, so it can be re-used)
function moveToUploaded(name) {
  const from = path.join(PHOTOS_DIR, name);
  if (!fs.existsSync(from)) return false;
  const dir = path.join(PHOTOS_DIR, "uploaded");
  fs.mkdirSync(dir, { recursive: true });
  let to = path.join(dir, name);
  if (fs.existsSync(to)) to = path.join(dir, `${Date.now()}-${name}`);
  fs.renameSync(from, to);
  return true;
}

function tidy() {
  if (!PHOTOS_DIR || !fs.existsSync(PHOTOS_DIR)) { console.log("Usage: node tests/seed/import-news.mjs --photos <folder> --tidy"); process.exit(1); }
  const manifest = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, "utf8")) : { items: [] };
  let moved = 0;
  for (const item of manifest.items) for (const name of item.photos ?? []) if (moveToUploaded(name)) moved++;
  console.log(`Moved ${moved} uploaded photo(s) to ${path.join(PHOTOS_DIR, "uploaded")}. The photos left in ${PHOTOS_DIR} are not uploaded yet.`);
}

// Upload the files of this article that aren't uploaded yet; records them in the manifest item
async function uploadMissingPhotos(item, files, manifest) {
  item.photos ??= [];
  let n = 0;
  for (const f of files) {
    if (item.photos.includes(f.name)) continue;
    if (await uploadPhoto(item.id, f)) {
      item.photos.push(f.name);
      fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));
      if (MOVE_UPLOADED) moveToUploaded(f.name);
      n++;
    }
  }
  return n;
}


// A page that shows each article next to the photos it would get, for a visual check
function writePhotoCheck(posts, photos) {
  const out = path.join(HERE, "photo-check.html");
  const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const src = (f) => path.relative(HERE, f.path).split(path.sep).map(encodeURIComponent).join("/");
  const rows = posts.map((p) => {
    const list = photos.byRow.get(p.rowNo) ?? [];
    const imgs = list.length
      ? list.map((f, i) => `<figure><img src="${src(f)}" alt=""><figcaption>${esc(f.name)}${i === 0 ? " <b>(الغلاف)</b>" : ""}</figcaption></figure>`).join("")
      : `<p class="none">لا صور - no photos</p>`;
    return `<section><h2>row ${p.rowNo} · ${esc(p.localTime ?? "")}</h2><p class="t">${esc(p.title)}</p><div class="g">${imgs}</div></section>`;
  }).join("\n");
  const skipped = photos.skipped.map((x) => `<li>${esc(x)}</li>`).join("");
  fs.writeFileSync(out, `<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><title>Photo check</title>
<style>body{font-family:system-ui,sans-serif;margin:24px;max-width:1100px}section{border-bottom:1px solid #ddd;padding:12px 0}
h2{font-size:14px;color:#666;margin:0}.t{font-size:18px;margin:4px 0 8px}.g{display:flex;flex-wrap:wrap;gap:8px}
figure{margin:0;width:180px}img{width:180px;height:135px;object-fit:cover;border-radius:6px;background:#eee}
figcaption{font-size:12px;direction:ltr;text-align:left}.none{color:#b00}</style>
<h1>Photo check - ${posts.length} articles</h1>${skipped ? `<p>Skipped files:</p><ul dir="ltr">${skipped}</ul>` : ""}
${rows}</html>`);
  console.log(`Visual check written: ${out}  (open it in your browser)`);
}

// ---------------------------------------------------------------- main
async function main() {
  if (TIDY) return tidy();
  if (!CSV_PATH || !fs.existsSync(CSV_PATH)) { console.log("Usage: node tests/seed/import-news.mjs <file.csv> [--photos <folder>] [--dry-run]"); process.exit(1); }
  if (PHOTOS_DIR && !fs.existsSync(PHOTOS_DIR)) { console.log(`Photos folder not found: ${PHOTOS_DIR}`); process.exit(1); }
  const text = fs.readFileSync(CSV_PATH, "utf8");
  if (text.includes("�") || !/\p{Script=Arabic}/u.test(text)) {
    console.log("The Arabic text looks broken. In Excel use File > Save As > \"CSV UTF-8 (Comma delimited)\".");
    process.exit(1);
  }
  const rows = parseCsv(text);
  // Two layouts are accepted:
  //  - the full Facebook export: Date, Time, Title (post text), Post ID, Website category
  //  - the "News for website" sheet: Date, Headline, Full text, Permalink (every row is news)
  const cols = rows[0] ?? {};
  const textCol = "full text" in cols ? "full text" : "title";
  const missing = ["date", textCol].filter((c) => !(c in cols));
  if (!("post id" in cols) && !("permalink" in cols)) missing.push("permalink");
  if (missing.length) { console.log(`Missing column(s): ${missing.join(", ")}`); process.exit(1); }
  const sameDay = new Map(); // posts without a time: keep the file order within a day (12:00, 12:01, ...)

  const manifest = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, "utf8")) : { site: SITE, items: [] };
  const already = new Set(manifest.items.map((i) => i.postId));
  const seen = new Set();
  const posts = [];
  let skippedCategory = 0, skippedEmpty = 0, skippedDone = 0, badDate = 0;
  for (const [i, r] of rows.entries()) {
    const rowNo = i + 1; // row number without the header = the number in the photo file names
    if ("website category" in r && r["website category"].toLowerCase() !== "news") { skippedCategory++; continue; }
    const body = (r[textCol] ?? "").replace(/\r\n/g, "\n").trim();
    // a ready headline is used unless the export cut it short with "…"
    const headline = (r["headline"] ?? "").replace(/#/g, "").replace(/\s+/g, " ").trim();
    const title = headline && !/(…|\.\.\.)$/.test(headline) && headline.length <= 200
      ? headline.replace(/[\s،,:؛\-–]+$/u, "") : makeTitle(body);
    if (!title || !body) { skippedEmpty++; continue; }
    const postId = r["post id"] || r["permalink"];
    if (seen.has(postId)) continue;
    seen.add(postId);
    if (already.has(postId)) {
      skippedDone++;
      const item = manifest.items.find((x) => x.postId === postId);
      if (item) item.rowNo = rowNo;
      continue;
    }
    let time = r["time"];
    if (!time) {
      const n = sameDay.get(r["date"]) ?? 0;
      sameDay.set(r["date"], n + 1);
      time = `12:${String(n).padStart(2, "0")}`;
    }
    const localTime = toIsoLocal(r["date"], time);
    if (!localTime) badDate++;
    posts.push({ postId, title, body, localTime, rowNo });
  }
  posts.sort((a, b) => String(a.localTime).localeCompare(String(b.localTime))); // oldest first

  console.log(`Rows: ${rows.length}. To import: ${posts.length}. Skipped: ${skippedCategory} not news, ${skippedEmpty} without text, ${skippedDone} already imported.`);
  if (badDate) console.log(`Warning: ${badDate} post(s) have a date I can't read; they keep today's date.`);

  // ---- photos: which files belong to which row
  const photos = PHOTOS_DIR ? scanPhotos(PHOTOS_DIR) : { byRow: new Map(), skipped: [] };
  if (PHOTOS_DIR) {
    const known = new Set([...posts.map((p) => p.rowNo), ...manifest.items.map((x) => x.rowNo)]);
    const total = [...photos.byRow.values()].reduce((a, l) => a + l.length, 0);
    console.log(`Photos: ${total} file(s) for ${photos.byRow.size} row(s).`);
    if (SHIFT_AFTER !== null) {
      if (!Number.isInteger(SHIFT_AFTER) || SHIFT_AFTER < 0) { console.log("--shift-after needs a whole number, for example --shift-after 8"); process.exit(1); }
      console.log(`Photo numbers above ${SHIFT_AFTER}` + (SHIFT_UNTIL !== null ? ` up to ${SHIFT_UNTIL}` : "") +
        ` are moved down by 1 ("news ${SHIFT_AFTER + 2}" goes to row ${SHIFT_AFTER + 1}).` +
        (SHIFT_UNTIL !== null ? ` From "news ${SHIFT_UNTIL + 1}" on, the number is the row.` : ""));
    }
    for (const s of photos.skipped) console.log(`  skipped file: ${s}`);
    for (const [row, list] of photos.byRow)
      if (!known.has(row)) console.log(`  no news on row ${row} for: ${list.map((f) => f.name).join(", ")}`);
    const noPhotos = posts.filter((p) => !(photos.byRow.get(p.rowNo) ?? []).length);
    if (noPhotos.length) {
      console.log(`Rows without any photo file: ${noPhotos.map((p) => p.rowNo).join(", ")}` +
        (ONLY_WITH_PHOTOS ? " - SKIPPED (--only-with-photos)" : " - imported without photos (add --only-with-photos to skip them)"));
      if (ONLY_WITH_PHOTOS) posts.splice(0, posts.length, ...posts.filter((p) => !noPhotos.includes(p)));
    }
  }

  const redoItems = REDO_FROM !== null ? manifest.items.filter((x) => x.rowNo >= REDO_FROM && !x.archived) : [];
  if (DRY && PHOTOS_DIR) {
    const all = [...manifest.items.filter((x) => !x.archived), ...posts].sort((a, b) => a.rowNo - b.rowNo);
    writePhotoCheck(all, photos);
  }
  if (DRY && redoItems.length) {
    console.log(`\nPhotos to REPLACE on ${redoItems.length} article(s) already imported (row ${REDO_FROM} on):`);
    for (const x of redoItems) {
      const list = photos.byRow.get(x.rowNo) ?? [];
      console.log(`  row ${String(x.rowNo).padStart(2)}  ${x.title}`);
      console.log(`          now: ${(x.photos ?? []).join(", ") || "(none)"}`);
      console.log(`          new: ${list.map((f) => f.name).join(", ") || "(none) - stays published without photos"}`);
    }
    console.log(`\nNew articles to import:`);
  }
  if (DRY) {
    for (const p of posts) {
      const list = photos.byRow.get(p.rowNo) ?? [];
      console.log(`  row ${String(p.rowNo).padStart(2)}  ${p.localTime ?? "?"}  ${p.title}`);
      console.log(`          photos: ${list.length ? list.map((f) => f.name).join(", ") : "(none)"}`);
    }
    return;
  }

  const pendingPhotos = manifest.items.filter((x) => !redoItems.includes(x) && !x.archived &&
    (photos.byRow.get(x.rowNo) ?? []).some((f) => !(x.photos ?? []).includes(f.name)));
  if (!posts.length && !pendingPhotos.length && !redoItems.length) { writeSql(manifest.items); console.log(`Nothing new to import. SQL file: ${SQL_OUT}`); return; }

  await login();
  let ok = 0, failed = 0, uploaded = 0;

  // replace the photos of articles from --redo-from on
  for (const item of redoItems) {
    console.log(`row ${item.rowNo}: replacing the photos of "${item.title}"`);
    const cur = await api("GET", `/api/admin/news/${item.id}`);
    if (!cur.ok) { console.log("  ! could not read this article - skipped\n"); continue; }
    let removed = 0;
    for (const ph of cur.data.photos ?? []) {
      const d = await api("DELETE", `/api/admin/news/${item.id}/photos/${ph.id}`);
      if (d.ok) removed++;
    }
    item.photos = [];
    fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));
    const files = photos.byRow.get(item.rowNo) ?? [];
    const n = await uploadMissingPhotos(item, files, manifest);
    uploaded += n;
    console.log(`  ${removed} old photo(s) removed, ${n} of ${files.length} uploaded`);
    if (!files.length) console.log("  no photo for this row - the article stays published, without photos");
    console.log("");
  }

  // photos missing on articles imported earlier (for example after an interrupted run)
  for (const item of pendingPhotos) {
    console.log(`row ${item.rowNo}: adding missing photos to "${item.title}"`);
    uploaded += await uploadMissingPhotos(item, photos.byRow.get(item.rowNo), manifest);
  }

  for (const p of posts) {
    console.log(`row ${p.rowNo}  ${p.localTime}  ${p.title}`);
    const c = await api("POST", "/api/admin/news", { json: { translations: [{ language: "ar", title: p.title, body: p.body }] } });
    if (!c.ok || !c.data?.id) { failed++; console.log("  FAILED to create\n"); continue; }
    const item = { postId: p.postId, id: c.data.id, localTime: p.localTime, title: p.title, rowNo: p.rowNo, photos: [] };
    manifest.items.push(item);
    fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));

    const files = photos.byRow.get(p.rowNo) ?? [];
    if (files.length) {
      const n = await uploadMissingPhotos(item, files, manifest);
      uploaded += n;
      console.log(`  ${n} of ${files.length} photo(s) uploaded`);
    }

    const pub = await api("POST", `/api/admin/news/${c.data.id}/publish`);
    if (pub.ok) { ok++; console.log("  published\n"); } else { failed++; console.log("  created as a draft, NOT published\n"); }
  }
  await api("POST", "/api/auth/logout", { quiet: true });
  writeSql(manifest.items);
  console.log(`Done: ${ok} published, ${failed} failed, ${uploaded} photo(s) uploaded.`);
  console.log(`Now run ${SQL_OUT} in the Neon SQL Editor (sets the original dates).`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
