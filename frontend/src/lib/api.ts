import { cacheLife, cacheTag } from "next/cache";
import { ENTRY_ID, type EntryKind } from "@/config/entries";
import { EVENT_ID } from "@/config/events";
import { NOTICE_ID } from "@/config/notices";
import { PLACE_ID } from "@/config/places";
import { API_INTERNAL_URL, upstreamHeaders } from "./api-upstream";

export type NewsDto = {
  id: string;
  slug: string;
  language: string;
  title: string;
  body: string;
  publishedAt: string;
  // A same-origin path (/api/files/...); pass it through coverUrl() (./cover).
  // Always the first photo's address (null without photos).
  coverImageUrl: string | null;
  // In display order. Missing from an older API; can be empty for an article
  // whose cover predates the gallery (then only coverImageUrl is set).
  photos?: NewsPhotoDto[];
};

// One photo of an article. `url` is a same-origin path: pass it through coverUrl().
export type NewsPhotoDto = { id: string; url: string };

// One row of the public list: a short excerpt (at most 300 characters, cut at a
// whole word, ending in "…" when the body was longer) and no body. `language`
// can differ from the requested one when that translation does not exist.
export type NewsSummaryDto = {
  id: string;
  slug: string;
  language: string;
  title: string;
  excerpt: string;
  publishedAt: string;
  coverImageUrl: string | null;
};

export { coverUrl } from "./cover";

export type NewsPage = {
  items: NewsSummaryDto[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
};

// Server-side only (server components, the proxy's article check, "use cache"
// functions): a relative /api URL means nothing on the server, so these call
// the API directly. Browser code uses relative /api/... paths instead (see
// ./auth-api and ./admin-api), which src/proxy.ts forwards to the same API.
// Every call sends the proxy secret (when configured): with one set, the API
// refuses any request without it.
const API_URL = API_INTERNAL_URL;

// ---------- One way to call the API ----------
// The API can be asleep (staging) and take a while to answer its first request:
// a page read waits long enough for that cold start, but never forever. The
// proxy's existence checks (*Exists below) keep a short timeout: they run
// before anything renders, and "unknown" (null) already lets the page decide.
const READ_TIMEOUT_MS = 25_000;
const CHECK_TIMEOUT_MS = 3_000;

// The API did not answer, answered too late or with an error. Logged once, with
// the endpoint's name only (no address, no query, no secret).
export class ApiUnavailableError extends Error {
  constructor(readonly endpoint: string) {
    super(`API unavailable: ${endpoint}`);
    this.name = "ApiUnavailableError";
  }
}

function unavailable(endpoint: string, reason: string): ApiUnavailableError {
  console.error(`[api] ${endpoint} unavailable (${reason})`);
  return new ApiUnavailableError(endpoint);
}

type CallOptions = { timeoutMs?: number };

// The response, whatever its status; throws ApiUnavailableError (logged) when
// there is none: no connection, or no answer within the timeout.
// Always no-store: the only cache is "use cache" (with its tags and lives).
// Without it, Next.js would also keep every 200 answer read inside "use cache"
// in its fetch cache for 15 minutes, untagged, so an admin change could stay
// invisible long after its tag was expired.
async function call(endpoint: string, path: string, opts: CallOptions = {}): Promise<Response> {
  try {
    return await fetch(`${API_URL}${path}`, {
      headers: upstreamHeaders(),
      cache: "no-store",
      signal: AbortSignal.timeout(opts.timeoutMs ?? READ_TIMEOUT_MS),
    });
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw unavailable(endpoint, timedOut ? "timeout" : "no connection");
  }
}

// The JSON body of a 2xx answer; null for a 404 when `notFound` allows it;
// anything else throws ApiUnavailableError (logged).
async function readJson<T>(endpoint: string, path: string, opts: CallOptions & { notFound: true }): Promise<T | null>;
async function readJson<T>(endpoint: string, path: string, opts?: CallOptions): Promise<T>;
async function readJson<T>(
  endpoint: string,
  path: string,
  opts: CallOptions & { notFound?: boolean } = {},
): Promise<T | null> {
  const res = await call(endpoint, path, opts);
  if (res.status === 404 && opts.notFound) return null;
  if (!res.ok) throw unavailable(endpoint, `HTTP ${res.status}`);
  try {
    return (await res.json()) as T;
  } catch {
    throw unavailable(endpoint, "invalid JSON");
  }
}

// Live existence check for the proxy: true/false when the API answered 200/404,
// null when it could not tell (unreachable, slow, or any other status).
async function exists(endpoint: string, path: string): Promise<boolean | null> {
  try {
    const res = await call(endpoint, path, { timeoutMs: CHECK_TIMEOUT_MS });
    if (res.status === 404) return false;
    return res.ok ? true : null;
  } catch {
    return null;
  }
}

// ---------- A failed read must never be cached ----------
// The page parts that must be in the first HTML (urgent banner, Discover,
// municipal history, the article/entry/event/notice/place pages) read through
// "use cache" functions. Those never throw (an error thrown inside "use cache"
// while a page is prerendered fails that prerender, even when caught outside).
// Instead, on a failure they return their fallback with FAILED_READ as their
// cache life, the shortest life wins over the one set for success:
//  - revalidate: 0 makes Next.js leave that part OUT of any prerendered page
//    (build or background revalidation): it is filled in at request time, so
//    no cached page version is ever missing the section;
//  - expire: 1 (it must be longer than revalidate) drops the entry after a
//    second, so the next request reads the API again.
// A successful answer keeps its normal caching (tag + 60 s).
// Those parts sit inside a <Suspense> or on a page with `instant = false`.
export const FAILED_READ = { stale: 0, revalidate: 0, expire: 1 } as const;

// Tags of the cached public data that admin saves expire at once
// (refreshPublicPage in ./public-revalidate, called from ./admin-api). The
// lives below stay as a fallback in case that call ever fails.
export const NEWS_CACHE_TAG = "news";
export const ENTRIES_CACHE_TAG = "entries";
export const EVENTS_CACHE_TAG = "events";
export const NOTICES_CACHE_TAG = "notices";
const PUBLIC_DATA = { stale: 30, revalidate: 60, expire: 3600 } as const;

// Inside "use cache" only: the read's value, or undefined when it failed (the
// failure is already logged), with FAILED_READ as this entry's cache life.
async function attempt<T>(read: () => Promise<T>): Promise<T | undefined> {
  try {
    return await read();
  } catch {
    cacheLife(FAILED_READ);
    return undefined;
  }
}

// Outside "use cache": turns a failed cached read back into an error.
function orThrow<T>(endpoint: string, value: T | undefined): T {
  if (value === undefined) throw new ApiUnavailableError(endpoint);
  return value;
}

export async function getNews(locale: string, page = 1, pageSize = 10): Promise<NewsPage> {
  return readJson<NewsPage>("news", `/api/news?lang=${locale}&page=${page}&pageSize=${pageSize}`);
}

// Returns null when the article does not exist or is not published (404);
// any other failure throws (ApiUnavailableError) so callers can show an
// "API down" state.
//
// Cached for a short time on purpose: the article page needs the answer
// before it renders so that an unknown slug gets a real HTTP 404. Under Cache
// Components, an uncached fetch there would make the route stream (and so
// answer 200). A failure is never cached (FAILED_READ).
export async function getNewsBySlug(locale: string, slug: string): Promise<NewsDto | null> {
  return orThrow("news article", await loadNewsBySlug(locale, slug));
}

async function loadNewsBySlug(locale: string, slug: string): Promise<NewsDto | null | undefined> {
  "use cache";
  cacheTag(NEWS_CACHE_TAG);
  cacheLife("minutes");
  return attempt(() =>
    readJson<NewsDto>("news article", `/api/news/${encodeURIComponent(slug)}?lang=${locale}`, { notFound: true }),
  );
}

// ---------- Entries (history, projects, places, services) ----------
// Lists, contact details and the council are read live (no-store) behind
// <Suspense>, so an edit in the admin shows up on the next visit. A failure is
// never cached: a live read is not stored, and the page shows its message.

// One row of a public list: published only, in display order. `category` and
// `status` are codes (see src/config/entries.ts); null when the kind has none.
export type EntrySummaryDto = {
  id: string;
  kind: EntryKind;
  category: string | null;
  status: string | null;
  year: number | null;
  // Can differ from the requested language (fallback).
  language: string;
  title: string;
  summary: string;
  // A same-origin path (/api/files/...); pass it through coverUrl().
  coverImageUrl: string | null;
};

export type EntryDto = EntrySummaryDto & {
  // Markdown, may be empty. Always render it with <Markdown> (raw HTML is ignored there).
  body: string;
  updatedAt: string | null;
};

export async function getEntries(kind: EntryKind, locale: string): Promise<EntrySummaryDto[]> {
  return readJson<EntrySummaryDto[]>("entries", `/api/entries?kind=${kind}&lang=${locale}`);
}

// null when the entry is missing or unpublished (404); other failures throw.
// Cached briefly for the same reason as getNewsBySlug: the entry page must have
// the answer before it renders. The proxy checks existence live (entryExists).
export async function getEntry(locale: string, id: string): Promise<EntryDto | null> {
  if (!ENTRY_ID.test(id)) return null;
  return orThrow("entry", await loadEntry(locale, id));
}

async function loadEntry(locale: string, id: string): Promise<EntryDto | null | undefined> {
  "use cache";
  cacheTag(ENTRIES_CACHE_TAG);
  cacheLife("minutes");
  return attempt(() =>
    readJson<EntryDto>("entry", `/api/entries/${encodeURIComponent(id)}?lang=${locale}`, { notFound: true }),
  );
}

// Live existence check for the proxy (same contract as newsExists below).
export async function entryExists(locale: string, id: string): Promise<boolean | null> {
  if (!ENTRY_ID.test(id)) return false;
  return exists("entry check", `/api/entries/${encodeURIComponent(id)}?lang=${locale}`);
}

// ---------- Events ----------
// Dates are UTC instants ("...Z"); show them with src/lib/event-time.ts, which
// always uses Beirut time. `category` is a code (src/config/events.ts).

export type EventSummaryDto = {
  id: string;
  category: string;
  startsAt: string;
  // All-day events: the start of the LAST day (inclusive).
  endsAt: string | null;
  isAllDay: boolean;
  // Can differ from the requested language (fallback).
  language: string;
  title: string;
  summary: string;
  // May be empty.
  location: string;
  // A same-origin path (/api/files/...); pass it through coverUrl().
  coverImageUrl: string | null;
};

export type EventDto = EventSummaryDto & {
  isPast: boolean;
  // Markdown, may be empty. Always render it with <Markdown>.
  body: string;
  // May be empty.
  organizer: string;
  // Only ever shown when it is an https:// address (isSafeMapUrl).
  mapUrl: string | null;
  updatedAt: string | null;
};

export type EventPage = {
  items: EventSummaryDto[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
};

// The lists are read live (no-store) behind <Suspense>, like the other lists:
// what is "upcoming" changes with the clock, and an edit shows up at once.
export async function getUpcomingEvents(locale: string, limit: number): Promise<EventSummaryDto[]> {
  return readJson<EventSummaryDto[]>("upcoming events", `/api/events/upcoming?lang=${locale}&limit=${limit}`);
}

export async function getPastEvents(locale: string, page: number, pageSize: number): Promise<EventPage> {
  return readJson<EventPage>("past events", `/api/events/past?lang=${locale}&page=${page}&pageSize=${pageSize}`);
}

// null when the event is missing or unpublished (404); other failures throw.
// Cached for the same reason as getEntry (the page needs the answer before it
// renders), but only briefly: at most about a minute old (`isPast` included).
// The proxy checks existence live first (eventExists).
export async function getEvent(locale: string, id: string): Promise<EventDto | null> {
  if (!EVENT_ID.test(id)) return null;
  return orThrow("event", await loadEvent(locale, id));
}

async function loadEvent(locale: string, id: string): Promise<EventDto | null | undefined> {
  "use cache";
  cacheTag(EVENTS_CACHE_TAG);
  cacheLife({ stale: 30, revalidate: 30, expire: 60 });
  return attempt(() =>
    readJson<EventDto>("event", `/api/events/${encodeURIComponent(id)}?lang=${locale}`, { notFound: true }),
  );
}

// Live existence check for the proxy (same contract as newsExists below).
export async function eventExists(locale: string, id: string): Promise<boolean | null> {
  if (!EVENT_ID.test(id)) return false;
  return exists("event check", `/api/events/${encodeURIComponent(id)}?lang=${locale}`);
}

// ---------- Notices (water cuts, road closures, fees, council decisions...) ----------
// Dates are UTC instants ("...Z") or null; show them with src/lib/event-time.ts
// (Beirut time). `category` and `priority` are codes (src/config/notices.ts).
// "Active" = published and not expired (no validUntil, or validUntil still
// ahead). A validFrom in the future does NOT hide a notice: it is shown as
// "from ...". Expired notices are in the archive.

export type NoticeSummaryDto = {
  id: string;
  category: string;
  priority: string;
  validFrom: string | null;
  validUntil: string | null;
  isExpired: boolean;
  // Can differ from the requested language (fallback).
  language: string;
  title: string;
  // May be empty.
  area: string;
  publishedAt: string | null;
};

export type NoticeDto = NoticeSummaryDto & {
  // Plain text, may be empty. NEVER render it as HTML or Markdown.
  body: string;
  updatedAt: string | null;
};

export type NoticePage = {
  items: NoticeSummaryDto[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
};

// An unknown category is a 400 from the API: callers only pass known codes.
export async function getActiveNotices(
  locale: string,
  limit: number,
  category?: string | null,
): Promise<NoticeSummaryDto[]> {
  const q = new URLSearchParams({ lang: locale, limit: String(limit) });
  if (category) q.set("category", category);
  return readJson<NoticeSummaryDto[]>("notices", `/api/notices?${q}`);
}

export async function getNoticeArchive(
  locale: string,
  page: number,
  pageSize: number,
  category?: string | null,
): Promise<NoticePage> {
  const q = new URLSearchParams({ lang: locale, page: String(page), pageSize: String(pageSize) });
  if (category) q.set("category", category);
  return readJson<NoticePage>("notice archive", `/api/notices/archive?${q}`);
}

// The urgent banner of every public page (at most 5, the API's own limit).
//
// Part of the prerendered page on purpose: the banner sits ABOVE the header, so
// if it streamed in after the first paint (a request-time "hole") it would push
// the whole page down (CLS up to 1.0). An `expire` of at least 5 minutes lets
// Next.js bake it into the static HTML; `revalidate: 60` regenerates that HTML
// in the background, so a new or ended urgent notice still shows up within
// about a minute.
//
// Never throws: null when the API cannot be reached. That answer is never
// cached (FAILED_READ): the banner is absent for that request only.
export async function getUrgentNotices(locale: string): Promise<NoticeSummaryDto[] | null> {
  "use cache";
  cacheTag(NOTICES_CACHE_TAG);
  cacheLife(PUBLIC_DATA);
  const notices = await attempt(() => readJson<unknown>("urgent notices", `/api/notices/urgent?lang=${locale}`));
  if (notices === undefined) return null;
  return Array.isArray(notices) ? (notices as NoticeSummaryDto[]) : [];
}

// null when the notice is missing or unpublished (404); other failures throw.
// Cached briefly, like getEvent (`isExpired` is at most about a minute old).
// The proxy checks existence live first (noticeExists).
export async function getNotice(locale: string, id: string): Promise<NoticeDto | null> {
  if (!NOTICE_ID.test(id)) return null;
  return orThrow("notice", await loadNotice(locale, id));
}

async function loadNotice(locale: string, id: string): Promise<NoticeDto | null | undefined> {
  "use cache";
  cacheTag(NOTICES_CACHE_TAG);
  cacheLife({ stale: 30, revalidate: 30, expire: 60 });
  return attempt(() =>
    readJson<NoticeDto>("notice", `/api/notices/${encodeURIComponent(id)}?lang=${locale}`, { notFound: true }),
  );
}

// Live existence check for the proxy (same contract as newsExists below).
export async function noticeExists(locale: string, id: string): Promise<boolean | null> {
  if (!NOTICE_ID.test(id)) return false;
  return exists("notice check", `/api/notices/${encodeURIComponent(id)}?lang=${locale}`);
}

// ---------- Discover page: header texts, history and places to see ----------
// Like the urgent banner (getUrgentNotices), all are part of the prerendered
// page: streamed in after the first paint they would push everything below
// them down. The springs API holds every "place to see" (springs, heritage
// sites, other sites), each with its category.
//
// Tagged DISCOVER_CACHE_TAG: every successful change in the admin expires them
// at once (refreshPublicPage in ./public-revalidate, called from ./admin-api),
// so the next visit reads the API again. `revalidate: 60` stays as a fallback
// in case that call ever fails.
// Never throw: when the API cannot be reached the page shows its default title
// and no places, for that request only (FAILED_READ: that answer is not cached).
export const DISCOVER_CACHE_TAG = "discover";

// null = not set (the page shows its default text, or a dash for a figure).
// Texts in the requested language only: an empty English title is null, never
// the Arabic one. The figures are the same in both languages.
export type DiscoverPageDto = {
  title: string | null;
  intro: string | null;
  // The village story: its opening line and text (line breaks kept).
  storyQuote: string | null;
  storyText: string | null;
  // At a glance.
  altitudeMeters: number | null;
  distanceFromBeirutKm: number | null;
  residents: number | null;
};

export type SpringPhotoDto = { id: string; url: string };

// Published only, in display order. On the English page `name` and
// `description` are the Arabic ones when no English text was entered.
export type SpringDto = {
  id: string;
  // "spring", "heritage" or "other".
  category: string;
  name: string;
  description: string;
  // `url` is a same-origin path: pass it through coverUrl().
  photos: SpringPhotoDto[];
};

export async function getDiscoverPage(locale: string): Promise<DiscoverPageDto | null> {
  "use cache";
  cacheTag(DISCOVER_CACHE_TAG);
  cacheLife(PUBLIC_DATA);
  const page = await attempt(() => readJson<DiscoverPageDto>("discover page", `/api/discover-page?lang=${locale}`));
  return page ?? null;
}

// The history entries of the Discover page. They sit above "Places to see", so
// streamed in late they would push a link to /discover#places off its target.
export async function getHistory(locale: string): Promise<EntrySummaryDto[] | null> {
  "use cache";
  cacheTag(DISCOVER_CACHE_TAG);
  cacheLife(PUBLIC_DATA);
  const entries = await attempt(() =>
    readJson<EntrySummaryDto[]>("history entries", `/api/entries?kind=history&lang=${locale}`),
  );
  return entries ?? null;
}

export async function getSprings(locale: string): Promise<SpringDto[] | null> {
  "use cache";
  cacheTag(DISCOVER_CACHE_TAG);
  cacheLife(PUBLIC_DATA);
  const springs = await attempt(() => readJson<unknown>("springs", `/api/springs?lang=${locale}`));
  if (springs === undefined) return null;
  return Array.isArray(springs) ? (springs as SpringDto[]) : [];
}

// One place to see, for its own page. null when it is missing or unpublished
// (404); other failures throw (and are not cached). Same tag and lifetime as the
// list. The proxy checks existence live first (placeExists).
export async function getSpring(locale: string, id: string): Promise<SpringDto | null> {
  if (!PLACE_ID.test(id)) return null;
  return orThrow("place", await loadSpring(locale, id));
}

async function loadSpring(locale: string, id: string): Promise<SpringDto | null | undefined> {
  "use cache";
  cacheTag(DISCOVER_CACHE_TAG);
  cacheLife(PUBLIC_DATA);
  return attempt(() =>
    readJson<SpringDto>("place", `/api/springs/${encodeURIComponent(id)}?lang=${locale}`, { notFound: true }),
  );
}

// Live existence check for the proxy (same contract as newsExists below).
export async function placeExists(locale: string, id: string): Promise<boolean | null> {
  if (!PLACE_ID.test(id)) return false;
  return exists("place check", `/api/springs/${encodeURIComponent(id)}?lang=${locale}`);
}

// ---------- Municipal history (council terms) ----------
// Part of the prerendered Municipality page, like the Discover page data above:
// the section sits above the mukhtars timeline, so streamed in late it would
// push everything below it down. Tagged MUNICIPALITY_CACHE_TAG: every council
// term change AND every council member change in the admin expires it at once
// (the term in office shows the council members), see refreshPublicPage in
// ./public-revalidate. `revalidate: 60` stays as a fallback.
export const MUNICIPALITY_CACHE_TAG = "municipality";

// Published only, by start year (a council before a committee of the same
// year), in the requested language: English falls back to Arabic per text.
export type CouncilTermDto = {
  id: string;
  startYear: number;
  // null = still in office ("today").
  endYear: number | null;
  isCommittee: boolean;
  president: string;
  note: string | null;
  // The first one is the highlight shown in the list.
  achievements: string[];
  // The council in office without saved members gets the council table's.
  members: { name: string; role: string | null }[];
};

// Never throws: null when the API cannot be reached, for that request only
// (FAILED_READ: that answer is not cached).
export async function getCouncilTerms(locale: string): Promise<CouncilTermDto[] | null> {
  "use cache";
  cacheTag(MUNICIPALITY_CACHE_TAG);
  cacheLife(PUBLIC_DATA);
  const terms = await attempt(() => readJson<unknown>("council terms", `/api/council-terms?lang=${locale}`));
  if (terms === undefined) return null;
  return Array.isArray(terms) ? (terms as CouncilTermDto[]) : [];
}

// ---------- Contact details, council ----------

// Any field may be null (never saved, or left empty).
export type SiteSettingsDto = {
  phone: string | null;
  secondaryPhone: string | null;
  email: string | null;
  address: string | null;
  openingHours: string | null;
  mapUrl: string | null;
  facebookUrl: string | null;
  instagramUrl: string | null;
};

// null when the API cannot be reached (the pages then simply show no details).
// Pages should call getSettings() from ./site-settings, which shares one
// request between the parts of a page that need it.
// Read live (no-store), so a failure is never cached.
export async function getSiteSettings(locale: string): Promise<SiteSettingsDto | null> {
  try {
    return await readJson<SiteSettingsDto>("site settings", `/api/site-settings?lang=${locale}`);
  } catch {
    return null;
  }
}

export type CouncilMemberDto = {
  id: string;
  name: string;
  position: string;
  photoUrl: string | null;
};

export async function getCouncil(locale: string): Promise<CouncilMemberDto[]> {
  return readJson<CouncilMemberDto[]>("council members", `/api/council?lang=${locale}`);
}

// Live (uncached) existence check, used by the proxy to answer an unknown slug
// with a real HTTP 404. Cache Components sends the page's static shell with a
// 200 before the page body resolves, so the page alone cannot set the status.
// true/false when the API answered 200/404; null when it could not be reached
// (the page then shows its own error state).
export async function newsExists(locale: string, slug: string): Promise<boolean | null> {
  return exists("news check", `/api/news/${encodeURIComponent(slug)}?lang=${locale}`);
}
