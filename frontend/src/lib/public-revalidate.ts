"use server";

// Server action: expires one cached part of the public site right after a
// change in the admin, so visitors see it on the next visit instead of up to a
// minute later:
//   "discover"      the Discover page (header texts, history, places to see),
//                   see getDiscoverPage / getHistory / getSprings in ./api;
//   "municipality"  the Municipality page's municipal history (council terms,
//                   and the council members shown for the term in office),
//                   see getCouncilTerms in ./api;
//   "news"          each article's own page (getNewsBySlug);
//   "entries"       each entry's own page (getEntry);
//   "events"        each event's own page (getEvent);
//   "notices"       each notice's own page (getNotice) and the urgent banner
//                   on every public page (getUrgentNotices).
// The lists, the contact details and the council members are read live, so
// they need nothing.
//
// Staff only. The session is checked the same way the admin area checks it
// (AdminGuard): GET /api/auth/me, here with the caller's own cookies, sent from
// this server straight to the API. Anyone who is not signed-in staff (no
// session, a non-staff account, a temporary password still to replace) is
// refused and nothing is cleared. Next.js also refuses server-action calls
// whose Origin is not this site.
//
// A server action can be called by anyone with any argument, so the tag is
// checked against a fixed list: the worst a caller can do is make the next
// visit read the API again.
import { revalidateTag } from "next/cache";
import { cookies } from "next/headers";
import {
  DISCOVER_CACHE_TAG,
  ENTRIES_CACHE_TAG,
  EVENTS_CACHE_TAG,
  MUNICIPALITY_CACHE_TAG,
  NEWS_CACHE_TAG,
  NOTICES_CACHE_TAG,
} from "./api";
import { API_INTERNAL_URL, upstreamHeaders } from "./api-upstream";

export type RefreshResult = "refreshed" | "refused" | "unavailable";

// Not exported: a "use server" file may only export async functions.
const ALLOWED_TAGS: readonly string[] = [
  DISCOVER_CACHE_TAG,
  MUNICIPALITY_CACHE_TAG,
  NEWS_CACHE_TAG,
  ENTRIES_CACHE_TAG,
  EVENTS_CACHE_TAG,
  NOTICES_CACHE_TAG,
];

export async function refreshPublicPage(tag: unknown): Promise<RefreshResult> {
  if (typeof tag !== "string" || !ALLOWED_TAGS.includes(tag)) return "refused";

  const cookieHeader = (await cookies()).toString();
  if (!cookieHeader) return "refused";

  // The same headers as every other server fetch (the proxy secret, when set),
  // plus the caller's cookies. new Headers() accepts any HeadersInit, so the
  // secret is kept whatever form upstreamHeaders() returns it in.
  const headers = new Headers(upstreamHeaders());
  headers.set("cookie", cookieHeader);

  let res: Response;
  try {
    res = await fetch(`${API_INTERNAL_URL}/api/auth/me`, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    return "unavailable";
  }
  if (res.status === 401 || res.status === 403) return "refused";
  if (!res.ok) return "unavailable";

  let me: unknown;
  try {
    me = await res.json();
  } catch {
    return "unavailable";
  }
  const roles =
    typeof me === "object" && me !== null && Array.isArray((me as { roles?: unknown }).roles)
      ? ((me as { roles: unknown[] }).roles.filter((r) => typeof r === "string") as string[])
      : [];
  const staff = roles.includes("Admin") || roles.includes("Editor");
  // Until a temporary password is replaced the API refuses every admin change,
  // so there is nothing to show yet either.
  const mustChange = (me as { mustChangePassword?: unknown }).mustChangePassword === true;
  if (!staff || mustChange) return "refused";

  // Expire now (no stale copy is served): the next visit waits for fresh data.
  revalidateTag(tag, { expire: 0 });
  return "refreshed";
}
