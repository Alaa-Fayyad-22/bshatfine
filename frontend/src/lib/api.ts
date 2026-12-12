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

export async function getNews(locale: string, page = 1, pageSize = 10): Promise<NewsPage> {
  const res = await fetch(`${API_URL}/api/news?lang=${locale}&page=${page}&pageSize=${pageSize}`, {
    headers: upstreamHeaders(),
    cache: "no-store",
    // Fail fast if the API is down so the page never hangs on it.
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    throw new Error(`Failed to load news: ${res.status}`);
  }

  return res.json();
}

// Returns null when the article does not exist or is not published (404);
// any other failure throws so callers can show an "API down" state.
//
// Cached for a short time on purpose: the article page needs the answer
// before it renders so that an unknown slug gets a real HTTP 404. Under Cache
// Components, an uncached fetch there would make the route stream (and so
// answer 200). Thrown errors are never cached.
export async function getNewsBySlug(locale: string, slug: string): Promise<NewsDto | null> {
  "use cache";
  cacheLife("minutes");

  const res = await fetch(`${API_URL}/api/news/${encodeURIComponent(slug)}?lang=${locale}`, {
    headers: upstreamHeaders(),
    signal: AbortSignal.timeout(5000),
  });

  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Failed to load news article: ${res.status}`);
  }

  return res.json();
}

// ---------- Entries (history, projects, places, services) ----------
// Lists, contact details and the council are read live (no-store) behind
// <Suspense>, so an edit in the admin shows up on the next visit. `signal`
// makes a dead API fail fast.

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
  const res = await fetch(`${API_URL}/api/entries?kind=${kind}&lang=${locale}`, {
    headers: upstreamHeaders(),
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`Failed to load entries: ${res.status}`);
  return res.json();
}

// null when the entry is missing or unpublished (404); other failures throw.
// Cached briefly for the same reason as getNewsBySlug: the entry page must have
// the answer before it renders. The proxy checks existence live (entryExists).
export async function getEntry(locale: string, id: string): Promise<EntryDto | null> {
  "use cache";
  cacheLife("minutes");

  if (!ENTRY_ID.test(id)) return null;
  const res = await fetch(`${API_URL}/api/entries/${encodeURIComponent(id)}?lang=${locale}`, {
    headers: upstreamHeaders(),
    signal: AbortSignal.timeout(5000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to load entry: ${res.status}`);
  return res.json();
}

// Live existence check for the proxy (same contract as newsExists below).
export async function entryExists(locale: string, id: string): Promise<boolean | null> {
  if (!ENTRY_ID.test(id)) return false;
  try {
    const res = await fetch(`${API_URL}/api/entries/${encodeURIComponent(id)}?lang=${locale}`, {
      headers: upstreamHeaders(),
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (res.status === 404) return false;
    return res.ok ? true : null;
  } catch {
    return null;
  }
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
  const res = await fetch(`${API_URL}/api/events/upcoming?lang=${locale}&limit=${limit}`, {
    headers: upstreamHeaders(),
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`Failed to load upcoming events: ${res.status}`);
  return res.json();
}

export async function getPastEvents(locale: string, page: number, pageSize: number): Promise<EventPage> {
  const res = await fetch(
    `${API_URL}/api/events/past?lang=${locale}&page=${page}&pageSize=${pageSize}`,
    { headers: upstreamHeaders(), cache: "no-store", signal: AbortSignal.timeout(5000) },
  );
  if (!res.ok) throw new Error(`Failed to load past events: ${res.status}`);
  return res.json();
}

// null when the event is missing or unpublished (404); other failures throw.
// Cached for the same reason as getEntry (the page needs the answer before it
// renders), but only briefly: at most about a minute old (`isPast` included).
// The proxy checks existence live first (eventExists).
export async function getEvent(locale: string, id: string): Promise<EventDto | null> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 30, expire: 60 });

  if (!EVENT_ID.test(id)) return null;
  const res = await fetch(`${API_URL}/api/events/${encodeURIComponent(id)}?lang=${locale}`, {
    headers: upstreamHeaders(),
    signal: AbortSignal.timeout(5000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to load event: ${res.status}`);
  return res.json();
}

// Live existence check for the proxy (same contract as newsExists below).
export async function eventExists(locale: string, id: string): Promise<boolean | null> {
  if (!EVENT_ID.test(id)) return false;
  try {
    const res = await fetch(`${API_URL}/api/events/${encodeURIComponent(id)}?lang=${locale}`, {
      headers: upstreamHeaders(),
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (res.status === 404) return false;
    return res.ok ? true : null;
  } catch {
    return null;
  }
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
  const res = await fetch(`${API_URL}/api/notices?${q}`, {
    headers: upstreamHeaders(),
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`Failed to load notices: ${res.status}`);
  return res.json();
}

export async function getNoticeArchive(
  locale: string,
  page: number,
  pageSize: number,
  category?: string | null,
): Promise<NoticePage> {
  const q = new URLSearchParams({ lang: locale, page: String(page), pageSize: String(pageSize) });
  if (category) q.set("category", category);
  const res = await fetch(`${API_URL}/api/notices/archive?${q}`, {
    headers: upstreamHeaders(),
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`Failed to load the notice archive: ${res.status}`);
  return res.json();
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
// Never throws: when the API cannot be reached the banner is simply absent,
// and that answer is kept for 30 seconds only, so a page rendered while the
// API was down does not stay without its banner.
export async function getUrgentNotices(locale: string): Promise<NoticeSummaryDto[] | null> {
  "use cache";
  try {
    const res = await fetch(`${API_URL}/api/notices/urgent?lang=${locale}`, {
      headers: upstreamHeaders(),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) throw new Error(`Failed to load urgent notices: ${res.status}`);
    const notices: unknown = await res.json();
    cacheLife({ stale: 30, revalidate: 60, expire: 3600 });
    return Array.isArray(notices) ? (notices as NoticeSummaryDto[]) : [];
  } catch {
    cacheLife({ stale: 30, revalidate: 30, expire: 3600 });
    return null;
  }
}

// null when the notice is missing or unpublished (404); other failures throw.
// Cached briefly, like getEvent (`isExpired` is at most about a minute old).
// The proxy checks existence live first (noticeExists).
export async function getNotice(locale: string, id: string): Promise<NoticeDto | null> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 30, expire: 60 });

  if (!NOTICE_ID.test(id)) return null;
  const res = await fetch(`${API_URL}/api/notices/${encodeURIComponent(id)}?lang=${locale}`, {
    headers: upstreamHeaders(),
    signal: AbortSignal.timeout(5000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to load notice: ${res.status}`);
  return res.json();
}

// Live existence check for the proxy (same contract as newsExists below).
export async function noticeExists(locale: string, id: string): Promise<boolean | null> {
  if (!NOTICE_ID.test(id)) return false;
  try {
    const res = await fetch(`${API_URL}/api/notices/${encodeURIComponent(id)}?lang=${locale}`, {
      headers: upstreamHeaders(),
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (res.status === 404) return false;
    return res.ok ? true : null;
  } catch {
    return null;
  }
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
// and no places, and that answer is kept for 30 seconds only.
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
  try {
    const res = await fetch(`${API_URL}/api/discover-page?lang=${locale}`, {
      headers: upstreamHeaders(),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) throw new Error(`Failed to load the Discover page texts: ${res.status}`);
    const page = (await res.json()) as DiscoverPageDto;
    cacheLife({ stale: 30, revalidate: 60, expire: 3600 });
    return page;
  } catch {
    cacheLife({ stale: 30, revalidate: 30, expire: 3600 });
    return null;
  }
}

// The history entries of the Discover page. They sit above "Places to see", so
// streamed in late they would push a link to /discover#places off its target.
export async function getHistory(locale: string): Promise<EntrySummaryDto[] | null> {
  "use cache";
  cacheTag(DISCOVER_CACHE_TAG);
  try {
    const entries = await getEntries("history", locale);
    cacheLife({ stale: 30, revalidate: 60, expire: 3600 });
    return entries;
  } catch {
    cacheLife({ stale: 30, revalidate: 30, expire: 3600 });
    return null;
  }
}

export async function getSprings(locale: string): Promise<SpringDto[] | null> {
  "use cache";
  cacheTag(DISCOVER_CACHE_TAG);
  try {
    const res = await fetch(`${API_URL}/api/springs?lang=${locale}`, {
      headers: upstreamHeaders(),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) throw new Error(`Failed to load springs: ${res.status}`);
    const springs: unknown = await res.json();
    cacheLife({ stale: 30, revalidate: 60, expire: 3600 });
    return Array.isArray(springs) ? (springs as SpringDto[]) : [];
  } catch {
    cacheLife({ stale: 30, revalidate: 30, expire: 3600 });
    return null;
  }
}

// One place to see, for its own page. null when it is missing or unpublished
// (404); other failures throw (and are not cached). Same tag and lifetime as the
// list. The proxy checks existence live first (placeExists).
export async function getSpring(locale: string, id: string): Promise<SpringDto | null> {
  "use cache";
  cacheTag(DISCOVER_CACHE_TAG);
  cacheLife({ stale: 30, revalidate: 60, expire: 3600 });

  if (!PLACE_ID.test(id)) return null;
  const res = await fetch(`${API_URL}/api/springs/${encodeURIComponent(id)}?lang=${locale}`, {
    headers: upstreamHeaders(),
    signal: AbortSignal.timeout(5000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to load place: ${res.status}`);
  return res.json();
}

// Live existence check for the proxy (same contract as newsExists below).
export async function placeExists(locale: string, id: string): Promise<boolean | null> {
  if (!PLACE_ID.test(id)) return false;
  try {
    const res = await fetch(`${API_URL}/api/springs/${encodeURIComponent(id)}?lang=${locale}`, {
      headers: upstreamHeaders(),
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (res.status === 404) return false;
    return res.ok ? true : null;
  } catch {
    return null;
  }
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

// Never throws: null when the API cannot be reached (kept 30 seconds only).
export async function getCouncilTerms(locale: string): Promise<CouncilTermDto[] | null> {
  "use cache";
  cacheTag(MUNICIPALITY_CACHE_TAG);
  try {
    const res = await fetch(`${API_URL}/api/council-terms?lang=${locale}`, {
      headers: upstreamHeaders(),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) throw new Error(`Failed to load the council terms: ${res.status}`);
    const terms: unknown = await res.json();
    cacheLife({ stale: 30, revalidate: 60, expire: 3600 });
    return Array.isArray(terms) ? (terms as CouncilTermDto[]) : [];
  } catch {
    cacheLife({ stale: 30, revalidate: 30, expire: 3600 });
    return null;
  }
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
export async function getSiteSettings(locale: string): Promise<SiteSettingsDto | null> {
  try {
    const res = await fetch(`${API_URL}/api/site-settings?lang=${locale}`, {
      headers: upstreamHeaders(),
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    return res.ok ? await res.json() : null;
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
  const res = await fetch(`${API_URL}/api/council?lang=${locale}`, {
    headers: upstreamHeaders(),
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`Failed to load council: ${res.status}`);
  return res.json();
}

// Live (uncached) existence check, used by the proxy to answer an unknown slug
// with a real HTTP 404. Cache Components sends the page's static shell with a
// 200 before the page body resolves, so the page alone cannot set the status.
// true/false when the API answered 200/404; null when it could not be reached
// (the page then shows its own error state).
export async function newsExists(locale: string, slug: string): Promise<boolean | null> {
  try {
    const res = await fetch(`${API_URL}/api/news/${encodeURIComponent(slug)}?lang=${locale}`, {
      headers: upstreamHeaders(),
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (res.status === 404) return false;
    return res.ok ? true : null;
  } catch {
    return null;
  }
}
