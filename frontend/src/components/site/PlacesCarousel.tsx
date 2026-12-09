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

// Only the first cards of the row load at once (desktop shows 3).
const EAGER_CARDS = 3;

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

  // Whether the row can scroll further back / forward. scrollLeft is 0 at the
  // start in both directions and negative towards the end in RTL.
  const measure = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const pos = Math.abs(el.scrollLeft);
    const max = el.scrollWidth - el.clientWidth;
    const next = { start: pos <= 1, end: pos >= max - 1 };
    setEnds((e) => (e.start === next.start && e.end === next.end ? e : next));
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    const resize = new ResizeObserver(onScroll);
    resize.observe(el);
    measure();
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("scroll", onScroll);
      resize.disconnect();
    };
  }, [measure]);

  // A new tab starts at the beginning of its row.
  useLayoutEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollTo({ left: 0, behavior: "instant" });
    measure();
  }, [filter, measure]);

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
