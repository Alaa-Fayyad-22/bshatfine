// Bshatfine - fill STAGING with sample content (news, entries, events, notices,
// the Discover page's places to see with photos, and the Discover page header).
//
//   node tests/seed/seed-staging.mjs --dry-run   show what would be created, send nothing
//   node tests/seed/seed-staging.mjs             create, add covers / photos, publish
//   node tests/seed/seed-staging.mjs --missing   add only what is not in the manifest yet
//   node tests/seed/seed-staging.mjs --cleanup   remove everything this script created,
//                                                and put the Discover header back
//   add --local to any of these to use the local dev API instead of staging
//   add --only <parts> to any of these to work on some parts only, comma-separated:
//     news, entries, events, notices, springs (the places to see), header
//     e.g. --local --only springs            (re)seed only the places to see
//          --local --cleanup --only springs  remove only the places to see
//
// The places to see are held by the springs API (type "spring" in the
// manifest), each with its category (spring, heritage or other). Seeding them
// first deletes any place in the manifest that is no longer in seed-content.mjs
// (or was seeded before categories existed), so a re-run never duplicates them.
//
// Staging: logs in as the staging Editor from the environment variables
// STAGING_EDITOR_EMAIL and STAGING_EDITOR_PASSWORD (never printed or saved).
// The Discover header is Admins only: with an Editor it is skipped (the rest
// still runs); set those variables to an Admin account to seed it too.
// --local: logs in as the local test Admin. Its password is read from
// tests/api/news-photos-tests.cmd (like the local API tests), or from
// LOCAL_ADMIN_PASSWORD if set; never printed or saved.
// Talks ONLY to the website (its /api proxy), never to Render directly.
// Plain Node 18+, no packages needed.
//
// Note: the script talks to the API directly, so the site's cached copy of the
// Discover page is not cleared by it: new places and the header show there
// within about a minute (the page's own refresh), not at once.

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { CONTENT } from "./seed-content.mjs";

// --local: fill the LOCAL dev API instead (http://localhost:5246, Origin = the local frontend),
// with its own manifest so it never mixes with staging.
const LOCAL = process.argv.includes("--local");
const SITE = LOCAL ? "http://localhost:5246" : "https://bshatfine.vercel.app";
const ORIGIN = LOCAL ? "http://localhost:3000" : SITE;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST = path.join(HERE, LOCAL ? "seed-manifest-local.json" : "seed-manifest.json");
const MODE = process.argv.includes("--cleanup") ? "cleanup"
           : process.argv.includes("--dry-run") ? "dry-run" : "seed";
const ONLY_MISSING = process.argv.includes("--missing"); // add only items not yet in the manifest

// --only news,springs (or --only=news,springs): the parts to work on. Each
// part is a manifest item type, except "header" (the Discover header).
const PARTS = { news: "news", entries: "entry", events: "event", notices: "notice", springs: "spring", header: "header" };
const ONLY = (() => {
  const i = process.argv.findIndex((a) => a === "--only" || a.startsWith("--only="));
  if (i < 0) return null;
  const value = process.argv[i].startsWith("--only=") ? process.argv[i].slice(7) : process.argv[i + 1];
  const names = (value ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const unknown = names.filter((n) => !PARTS[n]);
  if (!names.length || unknown.length) {
    console.log(`--only needs one or more of: ${Object.keys(PARTS).join(", ")}${unknown.length ? ` (unknown: ${unknown.join(", ")})` : ""}`);
    process.exit(1);
  }
  return new Set(names.map((n) => PARTS[n]));
})();
const wanted = (type) => !ONLY || ONLY.has(type);

const GAP_MS = 700;         // between requests (admin limit is 120/min)
const UPLOAD_GAP_MS = 4000; // between uploads (upload limit is 20/min)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let cookie = "";
let lastUpload = 0;

// ---------------------------------------------------------------- HTTP
async function api(method, url, { json, form, quiet } = {}) {
  for (let attempt = 1; attempt <= 15; attempt++) {
    await sleep(GAP_MS);
    const headers = { Origin: ORIGIN, Accept: "application/json" };
    if (cookie) headers.Cookie = cookie;
    let body;
    if (json !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(json); }
    if (form) body = form;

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

async function upload(url, png, name = "cover.png") {
  const wait = lastUpload + UPLOAD_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastUpload = Date.now();
  const form = new FormData();
  form.append("file", new Blob([png], { type: "image/png" }), name);
  return api("POST", url, { form });
}

// ---------------------------------------------------------------- cover images (PNG, no packages)
const CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

// palette: [sky top, sky bottom, sun, far hills, near hills]
const PALETTES = {
  news:     ["#cfe3ea", "#f4ead2", "#f6d58a", "#8fa98a", "#55724f"],
  history:  ["#e9d9bf", "#f6eee0", "#e7b877", "#b39b7a", "#7d6a50"],
  project:  ["#bfd8e6", "#eef4f2", "#f3cf7a", "#7fa6a0", "#3f6f68"],
  place:    ["#d7e7d0", "#f5f1df", "#f2c46d", "#93ad7c", "#4f6e3f"],
  service:  ["#dde3ee", "#f3f2ec", "#e9c98b", "#9aa7b8", "#5c6a80"],
  event:    ["#f1d8c4", "#f8efe3", "#f0a868", "#b8977a", "#7b5c49"],
};

// A 5 x 7 pixel font for the photo labels (only the characters they use).
const FONT = {
  A: "01110 10001 10001 11111 10001 10001 10001", E: "11111 10000 10000 11110 10000 10000 11111",
  G: "01110 10001 10000 10111 10001 10001 01111", H: "10001 10001 10001 11111 10001 10001 10001",
  I: "01110 00100 00100 00100 00100 00100 01110", N: "10001 11001 10101 10011 10001 10001 10001",
  O: "01110 10001 10001 10001 10001 10001 01110", P: "11110 10001 10001 11110 10000 10000 10000",
  R: "11110 10001 10001 11110 10100 10010 10001", S: "01111 10000 10000 01110 00001 00001 11110",
  T: "11111 00100 00100 00100 00100 00100 00100", "/": "00001 00010 00010 00100 01000 01000 10000",
  0: "01110 10001 10011 10101 11001 10001 01110", 1: "00100 01100 00100 00100 00100 00100 01110",
  2: "01110 10001 00001 00010 00100 01000 11111", 3: "11110 00001 00001 01110 00001 00001 11110",
  4: "00010 00110 01010 10010 11111 00010 00010", 5: "11111 10000 11110 00001 00001 10001 01110",
  6: "00110 01000 10000 11110 10001 10001 01110", 7: "11111 00001 00010 00100 01000 01000 01000",
  8: "01110 10001 10001 01110 10001 10001 01110", 9: "01110 10001 10001 01111 00001 00010 01100",
};
// True where the text has a lit pixel, at `scale` screen pixels per font pixel.
function textMask(text, scale) {
  const cols = text.length * 6 - 1;
  return {
    w: cols * scale, h: 7 * scale,
    at(x, y) {
      const fx = Math.floor(x / scale), fy = Math.floor(y / scale);
      const glyph = FONT[text[Math.floor(fx / 6)]];
      const gx = fx % 6;
      return Boolean(glyph) && gx < 5 && glyph.split(" ")[fy]?.[gx] === "1";
    },
  };
}

// section: a PALETTES key, or a palette array (the places to see bring their
// own, with a 6th colour: a pool of water, or with shape "arches" a stone
// wall with three arches). W x H: the drawing scales from 1600 x 900.
// label: white text on a dark band top-left, so photos are easy to tell apart.
function coverPng(section, seed, { W = 1600, H = 900, label = "", shape = "water" } = {}) {
  const [skyTop, skyBot, sun, far, near, extra] = (Array.isArray(section) ? section : PALETTES[section]).map((h) => h && hex(h));
  const sx = W / 1600, sy = H / 900;
  const ph = seed * 1.7, sunX = (300 + ((seed * 337) % 1000)) * sx, sunY = (210 + ((seed * 53) % 120)) * sy, sunR = 70 * sy;
  const poolX = W * (0.3 + ((seed * 0.17) % 0.35)), poolY = H * 0.88, poolRx = W * 0.18, poolRy = H * 0.05;
  // The wall: a block on the near hills with three round-topped openings.
  const wallL = W * (0.12 + ((seed * 0.13) % 0.4)), wallR = wallL + W * 0.42, wallT = H * 0.5, wallB = H;
  const archW = (wallR - wallL) / 7, archR = archW / 2, archT = wallT + (wallB - wallT) * 0.38;
  // The hills depend on x only: computed once per column.
  const farYs = new Float64Array(W), nearYs = new Float64Array(W);
  for (let x = 0; x < W; x++) {
    farYs[x] = (560 + 60 * Math.sin(x / sx / 210 + ph) + 30 * Math.sin(x / sx / 90 + ph * 2)) * sy;
    nearYs[x] = (700 + 50 * Math.sin(x / sx / 260 + ph * 3) + 20 * Math.sin(x / sx / 70 + ph)) * sy;
  }
  const text = label ? textMask(label.toUpperCase(), Math.max(4, Math.round(9 * sy))) : null;
  // Placed inside the middle 4:3 of the picture, so cards that crop it to 4:3
  // still show the whole label.
  const pad = 22 * sy, boxX = W * 0.135, boxY = 48 * sy;
  const boxW = text ? text.w + 2 * pad : 0, boxH = text ? text.h + 2 * pad : 0;
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) {
    const row = y * (W * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < W; x++) {
      let c = mix(skyTop, skyBot, y / H);
      const d = Math.hypot(x - sunX, y - sunY);
      if (d < sunR) c = sun; else if (d < sunR * 2.2) c = mix(sun, c, (d - sunR) / (sunR * 1.2));
      const farY = farYs[x], nearY = nearYs[x];
      if (y > farY) c = mix(far, near, Math.min(1, (y - farY) / (500 * sy)) * 0.4);
      if (y > nearY) c = mix(near, far, Math.min(1, (y - nearY) / (400 * sy)) * 0.25);
      if (extra && shape === "water") {
        const e = ((x - poolX) / poolRx) ** 2 + ((y - poolY) / poolRy) ** 2;
        if (e < 1) c = mix(extra, [255, 255, 255], 0.35 * (1 - e));
        else if (e < 1.3) c = mix(c, extra, 0.45);
      }
      if (extra && shape === "arches" && x >= wallL && x < wallR && y >= wallT) {
        // Stone courses: staggered blocks with darker joints.
        const course = Math.floor((y - wallT) / (34 * sy));
        const bx = (x - wallL + (course % 2) * 45 * sx) % (90 * sx), by = (y - wallT) % (34 * sy);
        c = bx < 4 * sx || by < 4 * sy ? mix(extra, [0, 0, 0], 0.22) : mix(extra, [0, 0, 0], ((course * 7 + Math.floor((x - wallL) / (90 * sx))) % 3) * 0.03);
        for (let k = 0; k < 3; k++) {
          const cx = wallL + archW * (1.5 + 2 * k); // openings 1, 3 and 5 of 7 equal parts
          const inside = Math.abs(x - cx) < archR && (y >= archT || Math.hypot(x - cx, y - archT) < archR);
          if (inside) { c = mix(extra, [28, 31, 29], 0.7); break; }
        }
      }
      if (text && x >= boxX && x < boxX + boxW && y >= boxY && y < boxY + boxH) {
        const tx = x - boxX - pad, ty = y - boxY - pad;
        c = tx >= 0 && ty >= 0 && tx < text.w && ty < text.h && text.at(tx, ty) ? [255, 255, 255] : mix(c, [20, 22, 21], 0.72);
      }
      const p = row + 1 + x * 3;
      raw[p] = c[0]; raw[p + 1] = c[1]; raw[p + 2] = c[2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- manifest
const readManifest = () => (fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, "utf8")) : { items: [] });
const saveManifest = (m) => fs.writeFileSync(MANIFEST, JSON.stringify(m, null, 2));

// ---------------------------------------------------------------- login / logout
const LOCAL_ADMIN_EMAIL = "alaafayyadp1+admintest@gmail.com";
const LOCAL_TESTS_CMD = path.join(HERE, "..", "api", "news-photos-tests.cmd");

// The local test Admin's password: from LOCAL_ADMIN_PASSWORD, else from the
// local API test script, where it is set as ADMIN_PASS. Never printed.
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
    const r = await api("GET", "/api/news?lang=ar", { quiet: true });
    if (r.ok) break;
    await sleep(5000);
  }
  const r = await api("POST", "/api/auth/login", { json: { email, password } });
  if (!r.ok) { console.log(`Login failed. Is the ${LOCAL ? "local test Admin" : "staging"} account enabled and the password right?`); process.exit(1); }
  if (r.data?.requiresTwoFactor) { console.log("This account needs 2FA; use an account without it."); process.exit(1); }
  console.log(`Logged in (${LOCAL ? "LOCAL test Admin, " : ""}${SITE}).\n`);
}
const logout = () => api("POST", "/api/auth/logout", { quiet: true });

// ---------------------------------------------------------------- create with fallbacks
// Some entry categories are not known for sure, so each item may list
// alternatives; the first one the API accepts is used.
async function createWithFallback(url, body, alternatives = []) {
  const tries = [{}, ...alternatives];
  for (const alt of tries) {
    const attempt = { ...body, ...alt };
    for (const k of Object.keys(attempt)) if (attempt[k] === undefined) delete attempt[k];
    const r = await api("POST", url, { json: attempt, quiet: alt !== tries[tries.length - 1] });
    if (r.status === 201 || r.status === 200) {
      if (Object.keys(alt).length) console.log(`  (used ${JSON.stringify(alt)})`);
      return r.data;
    }
    if (r.status !== 400) return null;
  }
  return null;
}

// ---------------------------------------------------------------- places to see and the Discover header
// 16:9 like the slider frame on tablets and computers, so the photos fill it.
const SPRING_PHOTO = { W: 2400, H: 1350 };
const PLACE_SHAPE = { spring: "water", heritage: "arches", other: "none" };
const HEADER_FIELDS = ["titleAr", "titleEn", "introAr", "introEn"];
const HEADER_SKIPPED = "Discover header skipped: needs an Admin account, fill it in the admin panel";
const pickHeader = (d) => Object.fromEntries(HEADER_FIELDS.map((k) => [k, d?.[k] ?? null]));

// Creates one place to see with its category (it starts hidden), adds its
// photos, then publishes it. The id goes into the manifest as soon as it
// exists, so --cleanup always finds it. placeNo: its number in its category.
async function seedSpring(p, manifest, placeNo) {
  const s = p.spring;
  const r = await api("POST", "/api/admin/springs", { json: {
    category: s.category,
    nameAr: s.nameAr, nameEn: s.nameEn ?? "", descriptionAr: s.descriptionAr, descriptionEn: s.descriptionEn ?? "",
  } });
  if (!r.ok || !r.data?.id) { console.log("  FAILED to create\n"); return false; }
  const id = r.data.id;
  if (r.data.category !== s.category) console.log(`  ! created as "${r.data.category}", expected "${s.category}"`);
  manifest.items.push({ type: "spring", id, title: p.title, category: s.category });
  saveManifest(manifest);

  let photos = 0;
  for (let i = 0; i < s.photos; i++) {
    const seedNo = { spring: 0, heritage: 100, other: 200 }[s.category] + placeNo * 10 + i;
    const label = `${s.category} ${placeNo} photo ${i + 1}/${s.photos}`;
    const png = coverPng(s.palette, seedNo, { ...SPRING_PHOTO, label, shape: PLACE_SHAPE[s.category] });
    const up = await upload(`/api/admin/springs/${id}/photos`, png, `${s.category}-${placeNo}-photo-${i + 1}.png`);
    if (up.ok) photos++;
  }
  console.log(`  ${photos} of ${s.photos} photos added`);
  const pub = await api("POST", `/api/admin/springs/${id}/publish`);
  console.log(pub.ok ? "  published\n" : "  created but NOT published\n");
  return pub.ok && photos === s.photos;
}

// Saves the header's current texts in the manifest (for --cleanup), then sets
// the sample ones. Admins only: anyone else gets 403 and it is skipped.
async function seedHeader(manifest) {
  console.log("Discover header");
  const cur = await api("GET", "/api/admin/discover-page", { quiet: true });
  if (cur.status === 403) { console.log(`  ${HEADER_SKIPPED}\n`); return "skipped"; }
  if (!cur.ok) { console.log(`  FAILED to read it (${cur.status}), not changed\n`); return "failed"; }
  const previous = pickHeader(cur.data);
  const r = await api("PUT", "/api/admin/discover-page", {
    json: { ...pickHeader(CONTENT.discoverHeader), version: cur.data.version ?? null }, quiet: true,
  });
  if (r.status === 403) { console.log(`  ${HEADER_SKIPPED}\n`); return "skipped"; }
  if (!r.ok) { console.log(`  FAILED to set it (${r.status}), not changed\n`); return "failed"; }
  manifest.discoverHeader = { previous, neverSavedBefore: cur.data.version == null };
  saveManifest(manifest);
  console.log("  set (the earlier texts are kept in the manifest for --cleanup)\n");
  return "set";
}

// Removes manifest items (places to see only) and drops them from the manifest.
async function removeStale(manifest, stale) {
  for (const it of stale) {
    const d = await api("DELETE", `/api/admin/springs/${it.id}`, { quiet: true }); // its photos go with it
    const done = d.ok || d.status === 404;
    console.log(`${done ? "removed " : "FAILED  "} earlier place: ${it.title ?? it.id}`);
    if (done) manifest.items = manifest.items.filter((x) => x !== it);
  }
  saveManifest(manifest);
  console.log("");
  return manifest.items.every((x) => !stale.includes(x));
}

// ---------------------------------------------------------------- seed
async function seed() {
  // --only works like --missing for the parts it names.
  if (fs.existsSync(MANIFEST) && !ONLY_MISSING && !ONLY && MODE !== "dry-run") {
    console.log(`${path.basename(MANIFEST)} already exists: run with --missing to add only what failed, --only to (re)seed some parts, or --cleanup first.`);
    process.exit(1);
  }
  const existing = readManifest();
  const full = [
    ...CONTENT.news.map((x) => ({ type: "news", title: x.body.translations[1]?.title, ...x })),
    ...CONTENT.entries.map((x) => ({ type: "entry", title: x.body.translations[1]?.title, ...x })),
    ...CONTENT.events.map((x) => ({ type: "event", title: x.body.translations[1]?.title, ...x })),
    ...CONTENT.notices.map((x) => ({ type: "notice", title: x.body.translations[1]?.title, ...x })),
    // Keyed by the English name, or the Arabic one when there is no English.
    ...CONTENT.springs.map((s) => ({ type: "spring", title: s.nameEn ?? s.nameAr, spring: s })),
  ].filter((p) => wanted(p.type));
  // Places in the manifest that are not in the content any more (or were
  // seeded before categories existed) are deleted first: no duplicates.
  const current = new Set(full.filter((p) => p.type === "spring").map((p) => p.title));
  const stale = wanted("spring")
    ? existing.items.filter((i) => i.type === "spring" && (!i.category || !current.has(i.title)))
    : [];
  const done = new Set(existing.items.filter((i) => !stale.includes(i)).map((i) => `${i.type}|${i.title}`));
  const plan = full.filter((p) => !done.has(`${p.type}|${p.title}`));
  // Set once: a re-run must not overwrite the saved earlier texts with the sample ones.
  const headerPlanned = wanted("header") && !existing.discoverHeader;
  if (!plan.length && !headerPlanned && !stale.length) { console.log("Nothing missing: everything is already created."); return; }
  const count = (t) => plan.filter((p) => p.type === t).length;
  const places = (c) => plan.filter((p) => p.type === "spring" && p.spring.category === c).length;
  console.log(`Plan: ${count("news")} news, ${count("entry")} entries, ${count("event")} events, ${count("notice")} notices, ` +
    `${count("spring")} places to see (${places("spring")} springs, ${places("heritage")} heritage, ${places("other")} other) ` +
    `= ${plan.length} items${headerPlanned ? ", plus the Discover header" : ""}` +
    `${stale.length ? `; first remove ${stale.length} earlier place(s)` : ""}`);
  if (MODE === "dry-run") {
    if (fs.existsSync(MANIFEST) && !ONLY_MISSING && !ONLY) {
      console.log(`(${path.basename(MANIFEST)} exists: this lists only what is missing; the real run needs --missing or --only)`);
    }
    for (const it of stale) console.log(`  remove earlier place  ${it.title}`);
    for (const p of plan) {
      if (p.type === "spring") {
        const s = p.spring;
        console.log(`  place  ${s.category.padEnd(8)} ${s.photos} photos ${SPRING_PHOTO.W}x${SPRING_PHOTO.H}  ${s.nameAr}` +
          (s.nameEn ? ` / ${s.nameEn}` : "  (no English: /en shows the Arabic)"));
      } else {
        console.log(`  ${p.type.padEnd(6)} ${p.body.kind ?? p.body.category ?? ""}  ${p.body.translations[0].title}`);
      }
    }
    if (headerPlanned) {
      console.log("  header (Admins only, skipped for an Editor; its current texts are saved first for --cleanup)");
      for (const k of HEADER_FIELDS) console.log(`    ${k}: ${CONTENT.discoverHeader[k]}`);
    }
    console.log("\nDry run: nothing was sent.");
    return;
  }

  await login();
  const manifest = existing.site ? existing : { site: SITE, createdAt: new Date().toISOString(), items: [] };
  saveManifest(manifest);
  if (stale.length && !(await removeStale(manifest, stale))) {
    await logout();
    console.log("Some earlier places could not be removed: nothing new was created. Run again.");
    process.exit(1);
  }
  const base = { news: "/api/admin/news", entry: "/api/admin/entries", event: "/api/admin/events", notice: "/api/admin/notices" };
  let ok = 0, failed = 0, seedNo = 0;
  // Each place's number within its category (its position in seed-content.mjs).
  const placeNo = (s) => CONTENT.springs.filter((x) => x.category === s.category).indexOf(s) + 1;

  for (const p of plan) {
    seedNo++;
    if (p.type === "spring") {
      console.log(`place (${p.spring.category}): ${p.spring.nameAr}${p.spring.nameEn ? ` / ${p.spring.nameEn}` : ""}`);
      (await seedSpring(p, manifest, placeNo(p.spring))) ? ok++ : failed++;
      continue;
    }
    console.log(`${p.type}: ${p.body.translations[1]?.title ?? p.body.translations[0].title}`);
    const created = await createWithFallback(base[p.type], p.body, p.alternatives);
    if (!created?.id) { failed++; console.log("  FAILED to create\n"); continue; }
    manifest.items.push({ type: p.type, id: created.id, title: p.body.translations[1]?.title });
    saveManifest(manifest);

    if (p.cover) {
      const section = p.type === "entry" ? p.body.kind : p.type;
      const up = await upload(`${base[p.type]}/${created.id}/cover`, coverPng(section, seedNo));
      if (!up.ok) console.log("  cover upload failed (item kept without a cover)");
    }
    const pub = await api("POST", `${base[p.type]}/${created.id}/publish`);
    if (pub.ok) { ok++; console.log("  published\n"); } else { failed++; console.log("  created but NOT published\n"); }
  }
  const header = headerPlanned ? await seedHeader(manifest)
    : wanted("header") ? "already set" : "not included (--only)";
  await logout();
  console.log(`Done: ${ok} published, ${failed} failed; Discover header: ${header}. Manifest: ${MANIFEST}`);
  console.log(`To remove it later: node tests/seed/seed-staging.mjs --cleanup${LOCAL ? " --local" : ""}` +
    `${ONLY ? ` --only ${Object.keys(PARTS).filter((k) => ONLY.has(PARTS[k])).join(",")}` : ""}`);
}

// ---------------------------------------------------------------- cleanup
// With --only: only the parts it names; the rest stays in the manifest.
async function cleanup() {
  const m = readManifest();
  const mine = m.items.filter((it) => wanted(it.type));
  const headerToo = Boolean(m.discoverHeader) && wanted("header");
  if (!mine.length && !headerToo) { console.log("Nothing to clean up."); return; }
  await login();
  const base = { news: "/api/admin/news", entry: "/api/admin/entries", event: "/api/admin/events", notice: "/api/admin/notices", spring: "/api/admin/springs" };
  const left = m.items.filter((it) => !wanted(it.type));
  for (const it of mine) {
    const url = `${base[it.type]}/${it.id}`;
    let done;
    if (it.type === "spring") {
      const d = await api("DELETE", url, { quiet: true });                       // its photos go with it
      done = d.ok || d.status === 404;
    } else if (it.type === "news") {
      const r = await api("POST", `${url}/archive`, { quiet: true });          // published news can only be archived
      done = r.ok || r.status === 400 || r.status === 404;                       // 400 = already archived / still a draft
      if (r.status === 400) { const d = await api("DELETE", url, { quiet: true }); done = d.ok || d.status === 400 || d.status === 404; }
    } else {
      await api("POST", `${url}/unpublish`, { quiet: true });
      const d = await api("DELETE", url, { quiet: true });
      done = d.ok || d.status === 404;
    }
    console.log(`${done ? "removed " : "FAILED  "} ${it.type}: ${it.title ?? it.id}`);
    if (!done) left.push(it);
  }

  // Put the Discover header back to what it was before the seed.
  let headerLeft = Boolean(m.discoverHeader) && !headerToo; // not included: kept as it is
  if (headerToo) {
    const cur = await api("GET", "/api/admin/discover-page", { quiet: true });
    const r = cur.ok
      ? await api("PUT", "/api/admin/discover-page", {
          json: { ...pickHeader(m.discoverHeader.previous), version: cur.data.version ?? null }, quiet: true })
      : cur;
    headerLeft = !r.ok;
    if (r.status === 403) console.log("NOT restored: Discover header (needs an Admin account; run --cleanup as an Admin, or set it in the admin panel)");
    else if (!r.ok) console.log(`FAILED   Discover header (${r.status})`);
    else console.log(`restored Discover header${m.discoverHeader.neverSavedBefore ? " (to empty: it had never been saved)" : ""}`);
  }

  await logout();
  if (left.length || headerLeft) {
    m.items = left;
    if (!headerLeft) delete m.discoverHeader;
    saveManifest(m);
    const failedHere = mine.filter((it) => left.includes(it)).length;
    if (ONLY && !failedHere && !(headerToo && headerLeft)) {
      console.log(`Done: the ${[...ONLY].join(", ")} part(s) removed; ${left.length} other item(s)${headerLeft ? " and the Discover header" : ""} kept in the manifest.`);
    } else {
      console.log(`${left.length} item(s)${headerLeft ? " and the Discover header" : ""} left in the manifest, run --cleanup again.`);
    }
  } else { fs.unlinkSync(MANIFEST); console.log("All sample content removed (news are archived, so hidden from the site)."); }
}

(MODE === "cleanup" ? cleanup() : seed()).catch((e) => { console.error(e.message); process.exit(1); });
