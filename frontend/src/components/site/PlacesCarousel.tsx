"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { SiteImage, smallImage } from "@/components/SiteImage";
import { PLACE_CATEGORIES, type PlaceCategory } from "@/config/places";
import { getDirection } from "@/i18n/routing";
import { NewsGallery } from "./NewsGallery";

export type PlaceItem = {
  id: string;
  category: PlaceCategory;
  name: string;
  description: string;
  // Full-quality same-origin /api/files/... paths, in display order (checked).
  photos: string[];
};

type Filter = "all" | PlaceCategory;
type Ends = { start: boolean; end: boolean };

// Only the first cards of the row load at once (desktop shows 3).
const EAGER_CARDS = 3;
// When the row counts as still again (see "Scroll sessions" below). With the
// scrollend event these only guard against a lost event; without it (older
// Safari) they are the end signal: a little longer for an arrow, whose smooth
// scroll must never be cut short.
const HAS_SCROLLEND = typeof window !== "undefined" && "onscrollend" in window;
const IDLE_MS = HAS_SCROLLEND ? 1500 : 150;
const ARROW_IDLE_MS = HAS_SCROLLEND ? 1500 : 300;

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function Chevron() {
  // Points to the inline start ("previous" in LTR); mirrored in CSS for the
  // other button and for RTL (same icon as NewsGallery).
  return (
    <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 5l-7 7 7 7" />
    </svg>
  );
}

// "Places to see" on the Discover page: category tabs, one horizontal row of
// cards (native scrolling with scroll-snap, so swipes and trackpads just work)
// with previous/next buttons that move one page of cards, and under the row a
// detail panel for the card that was pressed (its photos in the NewsGallery
// slider, then its name and description). The panel's photos only load once it
// is opened. Everything follows the reading direction: in Arabic "next" is on
// the left and the row scrolls to the left.
export function PlacesCarousel({ items }: { items: PlaceItem[] }) {
  const t = useTranslations("Discover.places");
  const locale = useLocale();
  const dir = getDirection(locale === "ar" ? "ar" : "en");
  const uid = useId();
  const trackId = `${uid}-track`;
  const panelId = `${uid}-panel`;
  const headingId = `${uid}-heading`;

  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [ends, setEnds] = useState<Ends>({ start: true, end: true });
  // What the IntersectionObserver last saw, and whether the row is moving:
  // the arrows' disabled state is only committed once it stops.
  const seen = useRef<Ends>({ start: true, end: true });
  const moving = useRef(false);
  // The arrows' handler, set up with the row's listeners below.
  const goRef = useRef<((step: 1 | -1) => void) | null>(null);
  const trackRef = useRef<HTMLUListElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  // Set when the panel is opened (not on close), so the effect below moves to it.
  const focusPanel = useRef(false);

  const present = new Set(items.map((i) => i.category));
  const tabs: Filter[] = ["all", ...PLACE_CATEGORIES.filter((c) => present.has(c))];
  const shown = filter === "all" ? items : items.filter((i) => i.category === filter);
  const open = openId ? shown.find((i) => i.id === openId) ?? null : null;

  // Commits what the observer saw to the arrows (no render if unchanged).
  const applyEnds = useCallback(() => {
    const next = seen.current;
    setEnds((e) => (e.start === next.start && e.end === next.end ? e : next));
  }, []);

  // Whether the row can scroll further back / forward: an IntersectionObserver
  // on the first and last card, so nothing runs per scroll event. A card counts
  // as reached when (almost) all of it is inside the row. Works the same in
  // RTL. While the row moves the result is only noted, and applied when it
  // stops, so React never re-renders mid-scroll.
  const firstId = shown[0]?.id;
  const lastId = shown[shown.length - 1]?.id;
  useEffect(() => {
    const el = trackRef.current;
    const first = el?.firstElementChild;
    const last = el?.lastElementChild;
    if (!el || !first || !last) {
      seen.current = { start: true, end: true };
      applyEnds();
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        let { start, end } = seen.current;
        for (const entry of entries) {
          const reached = entry.intersectionRatio >= 0.98;
          if (entry.target === first) start = reached;
          if (entry.target === last) end = reached;
        }
        seen.current = { start, end };
        if (!moving.current) applyEnds();
      },
      { root: el, threshold: [0, 0.98, 1] },
    );
    io.observe(first);
    if (last !== first) io.observe(last);
    return () => io.disconnect();
  }, [firstId, lastId, applyEnds]);

  // Scroll sessions. From the first movement until the row is still again it
  // carries data-scrolling (set once at the start, removed once at the end; no
  // React state in between):
  //  - "user" (swipe, trackpad, wheel): the cards ignore the pointer, so no
  //    hover zoom or hit test runs for each card sliding under a resting mouse;
  //  - "arrow": the same, and scroll-snap is off (globals.css). The arrows
  //    scroll smoothly to an exact card edge; with snap on, the browser
  //    re-targets that animation to snap points while it runs, which made it
  //    hesitate or jump back. Snap returns at the end, already on a card.
  // The end is the scrollend event (for an arrow: once at its target), with a
  // timer as fallback.
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    let timer = 0;
    let target: number | null = null; // the arrow's goal, as a distance from the start

    const finish = () => {
      window.clearTimeout(timer);
      timer = 0;
      target = null;
      moving.current = false;
      delete el.dataset.scrolling;
      applyEnds();
    };
    const arm = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(finish, target === null ? IDLE_MS : ARROW_IDLE_MS);
    };
    const onScroll = () => {
      if (!moving.current) {
        moving.current = true;
        el.dataset.scrolling = "user";
      }
      arm();
    };
    const onScrollEnd = () => {
      // An arrow that was re-targeted is still under way.
      if (target !== null && Math.abs(Math.abs(el.scrollLeft) - target) > 1) return;
      finish();
    };

    // One page forward (1) or back (-1): to the first card of that page,
    // clamped to the row. A second press during the animation moves on from
    // the current target (the browser re-targets the smooth scroll), so fast
    // double presses go exactly two pages, without a stop in between.
    goRef.current = (step) => {
      const cards = Array.from(el.children) as HTMLElement[];
      const max = el.scrollWidth - el.clientWidth;
      if (cards.length === 0 || max <= 0) return;
      const style = getComputedStyle(el);
      const rtl = style.direction === "rtl";
      const padStart = parseFloat(rtl ? style.paddingRight : style.paddingLeft) || 0;
      const padding = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
      const gap = parseFloat(style.columnGap) || 0;
      // Each card's start as a distance from the row's start (scrollLeft is 0
      // at the start in both directions and negative towards the end in RTL).
      const pos = Math.abs(el.scrollLeft);
      const box = el.getBoundingClientRect();
      const starts = cards.map((li) => {
        const r = li.getBoundingClientRect();
        return (rtl ? box.right - padStart - r.right : r.left - box.left - padStart) + pos;
      });
      const width = cards[0].getBoundingClientRect().width;
      const visible = Math.max(1, Math.round((el.clientWidth - padding + gap) / (width + gap)));

      const from = target ?? pos;
      let index = 0;
      starts.forEach((x, i) => {
        if (x <= from + 1) index = i;
      });
      const to = Math.min(Math.max(index + step * visible, 0), cards.length - 1);
      const goal = Math.round(Math.min(Math.max(starts[to], 0), max));
      if (Math.abs(goal - from) < 1) return;

      // Start loading and decoding that page's photos before it moves in.
      for (const li of cards.slice(to, to + visible)) {
        const img = li.querySelector("img");
        if (!img) continue;
        if (img.loading === "lazy") img.loading = "eager";
        img.decode().catch(() => {});
      }

      target = goal;
      if (el.dataset.scrolling !== "arrow") el.dataset.scrolling = "arrow";
      moving.current = true;
      arm();
      el.scrollTo({ left: rtl ? -goal : goal, behavior: reducedMotion() ? "instant" : "smooth" });
    };

    el.addEventListener("scroll", onScroll, { passive: true });
    if (HAS_SCROLLEND) el.addEventListener("scrollend", onScrollEnd);
    return () => {
      goRef.current = null;
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("scrollend", onScrollEnd);
      window.clearTimeout(timer);
      moving.current = false;
      delete el.dataset.scrolling;
    };
  }, [applyEnds]);

  // A new tab starts at the beginning of its row.
  useLayoutEffect(() => {
    trackRef.current?.scrollTo({ left: 0, behavior: "instant" });
  }, [filter]);

  // On open: bring the panel into view and move focus to its heading.
  useEffect(() => {
    if (!openId || !focusPanel.current) return;
    focusPanel.current = false;
    panelRef.current?.scrollIntoView({ behavior: reducedMotion() ? "instant" : "smooth", block: "start" });
    headingRef.current?.focus({ preventScroll: true });
  }, [openId]);

  function chooseTab(key: Filter) {
    if (key === filter) return;
    setFilter(key);
    setOpenId(null);
  }

  function page(step: 1 | -1) {
    goRef.current?.(step);
  }

  function cardButton(id: string) {
    return trackRef.current?.querySelector<HTMLButtonElement>(`[data-place="${CSS.escape(id)}"]`) ?? null;
  }

  function toggle(id: string) {
    if (openId === id) {
      setOpenId(null);
      return;
    }
    focusPanel.current = true;
    setOpenId(id);
  }

  function close() {
    const id = openId;
    setOpenId(null);
    if (id) cardButton(id)?.focus();
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "Escape" || !openId) return;
    e.preventDefault();
    close();
  }

  return (
    <div className="places" dir={dir} onKeyDown={onKeyDown}>
      <div className="places-bar">
        <div className="filters" role="group" aria-label={t("filtersLabel")}>
          {tabs.map((key) => (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => chooseTab(key)}>
              {t(`filters.${key}`)}
            </button>
          ))}
        </div>
        <div className="places-arrows">
          <button
            type="button"
            className="places-nav prev"
            aria-label={t("previous")}
            aria-controls={trackId}
            aria-disabled={ends.start || undefined}
            onClick={() => page(-1)}
          >
            <Chevron />
          </button>
          <button
            type="button"
            className="places-nav next"
            aria-label={t("next")}
            aria-controls={trackId}
            aria-disabled={ends.end || undefined}
            onClick={() => page(1)}
          >
            <Chevron />
          </button>
        </div>
      </div>

      <ul ref={trackRef} id={trackId} className="places-track" aria-label={t("listLabel")}>
        {shown.map((item, i) => {
          const thumb = item.photos[0];
          const selected = item.id === openId;
          return (
            <li key={item.id} className="places-item">
              <button
                type="button"
                className="places-card"
                data-place={item.id}
                data-cat={item.category}
                aria-expanded={selected}
                aria-controls={panelId}
                onClick={() => toggle(item.id)}
              >
                <span className="places-photo">
                  {thumb ? (
                    // Decorative: the name is right under it.
                    <SiteImage
                      src={smallImage(thumb)}
                      alt=""
                      fill
                      sizes="(min-width: 1024px) 400px, (min-width: 600px) 50vw, 85vw"
                      loading={i < EAGER_CARDS ? "eager" : "lazy"}
                      decoding="async"
                    />
                  ) : (
                    <span className="places-nophoto" aria-hidden />
                  )}
                </span>
                <span className="label">{t(`categories.${item.category}`)}</span>
                <span className="t" dir="auto">
                  {item.name}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <div id={panelId} className="places-slot">
        {open && (
          <section
            ref={panelRef}
            key={open.id}
            className="places-panel"
            aria-labelledby={headingId}
          >
            <button type="button" className="places-close" aria-label={t("close")} onClick={close}>
              <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2.2" strokeLinecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
            {open.photos.length > 0 && (
              <NewsGallery
                photos={open.photos}
                title={open.name}
                label={t("photosLabel", { name: open.name })}
                sizes="(min-width: 1260px) 1180px, 100vw"
                // Mounted only once the panel is open, so loading the current
                // photo and its neighbours at once costs nothing before that.
                loading="eager"
              />
            )}
            <div className="places-text">
              <h3 ref={headingRef} id={headingId} className="places-name" tabIndex={-1} dir="auto">
                {open.name}
              </h3>
              <p className="lead places-description" dir="auto">
                {open.description}
              </p>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
