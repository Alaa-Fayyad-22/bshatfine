"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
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

// Only the first cards of the row load at once (desktop shows 3).
const EAGER_CARDS = 3;
// How long after the last scroll event the row counts as still (see below).
const SCROLL_IDLE_MS = 150;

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
  const rtl = dir === "rtl";
  const uid = useId();
  const trackId = `${uid}-track`;
  const panelId = `${uid}-panel`;
  const headingId = `${uid}-heading`;

  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [ends, setEnds] = useState({ start: true, end: true });
  const trackRef = useRef<HTMLUListElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  // Set when the panel is opened (not on close), so the effect below moves to it.
  const focusPanel = useRef(false);

  const present = new Set(items.map((i) => i.category));
  const tabs: Filter[] = ["all", ...PLACE_CATEGORIES.filter((c) => present.has(c))];
  const shown = filter === "all" ? items : items.filter((i) => i.category === filter);
  const open = openId ? shown.find((i) => i.id === openId) ?? null : null;

  // Whether the row can scroll further back / forward: an IntersectionObserver
  // on the first and last card, so nothing runs per scroll event and React
  // only re-renders when an arrow actually turns on or off. A card counts as
  // reached when (almost) all of it is inside the row. Works the same in RTL.
  const firstId = shown[0]?.id;
  const lastId = shown[shown.length - 1]?.id;
  useEffect(() => {
    const el = trackRef.current;
    const first = el?.firstElementChild;
    const last = el?.lastElementChild;
    if (!el || !first || !last) {
      setEnds((e) => (e.start && e.end ? e : { start: true, end: true }));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        setEnds((e) => {
          let { start, end } = e;
          for (const entry of entries) {
            const reached = entry.intersectionRatio >= 0.98;
            if (entry.target === first) start = reached;
            if (entry.target === last) end = reached;
          }
          return start === e.start && end === e.end ? e : { start, end };
        });
      },
      { root: el, threshold: [0, 0.98, 1] },
    );
    io.observe(first);
    if (last !== first) io.observe(last);
    return () => io.disconnect();
  }, [firstId, lastId]);

  // While the row is moving, the cards ignore the pointer (CSS, see
  // data-scrolling in globals.css): otherwise every frame a new card slides
  // under a resting mouse, which costs a hit test, React's pointer events and
  // the photo's hover zoom starting and stopping. One attribute set at the
  // start and removed when scrolling stops; no React state.
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    let timer = 0;
    const idle = () => {
      timer = 0;
      delete el.dataset.scrolling;
    };
    const onScroll = () => {
      if (!timer) el.dataset.scrolling = "";
      else window.clearTimeout(timer);
      timer = window.setTimeout(idle, SCROLL_IDLE_MS);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      window.clearTimeout(timer);
      delete el.dataset.scrolling;
    };
  }, []);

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
    const el = trackRef.current;
    if (!el) return;
    if ((step === -1 && ends.start) || (step === 1 && ends.end)) return;
    // One page = the visible cards and the gap after them (scroll-snap then
    // lands exactly on the next card). "Forward" is to the left in RTL.
    const style = getComputedStyle(el);
    const gap = parseFloat(style.columnGap) || 0;
    const padding = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
    const amount = (el.clientWidth - padding + gap) * step * (rtl ? -1 : 1);
    el.scrollBy({ left: amount, behavior: reducedMotion() ? "instant" : "smooth" });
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
