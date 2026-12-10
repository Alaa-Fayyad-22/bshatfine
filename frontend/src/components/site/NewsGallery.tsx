"use client";

import { useId, useRef, useState, type KeyboardEvent, type TouchEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { SiteImage } from "@/components/SiteImage";
import { getDirection } from "@/i18n/routing";
import { formatNumber } from "@/lib/numbers";

// Shortest horizontal finger movement that counts as a swipe, in pixels.
const SWIPE_MIN = 40;

function Chevron() {
  // Points to the inline start ("previous" in LTR); mirrored in CSS for the
  // other button and for RTL.
  return (
    <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 5l-7 7 7 7" />
    </svg>
  );
}

// The photos of a news article, one at a time, in a fixed-ratio frame (no
// layout shift, portrait photos never cropped). Previous/next buttons on the
// sides follow the reading direction: in Arabic "next" is on the LEFT. The
// arrow keys (when the slider has focus) and swipes are mirrored the same way.
// Wraps around at both ends. No autoplay.
//
// Only the current photo and its two neighbours are in the page: the current
// one loads eagerly, the neighbours load eagerly too but stay hidden, so the
// next click is instant; the others are not loaded until they become a
// neighbour. None is high priority by default: that is the hero photo above
// (the LCP).
//
// Also used on the page of a place to see (discover/places/[id]): there `label`
// names the place, `sizes` fits the wider frame and `highPriority` is on.
export function NewsGallery({
  photos,
  title,
  label,
  sizes = "(min-width: 860px) 760px, 100vw",
  loading = "eager",
  highPriority = false,
}: {
  // Same-origin /api/files/... paths, in display order (already checked).
  photos: string[];
  title: string;
  // The carousel's accessible name (default: "Article photos").
  label?: string;
  sizes?: string;
  // "eager": every mounted photo (the news article). "first-eager": only the
  // first photo, the others lazy. "lazy": all lazy.
  loading?: "eager" | "first-eager" | "lazy";
  // Fetch the first photo with high priority.
  highPriority?: boolean;
}) {
  const t = useTranslations("News.gallery");
  const locale = useLocale();
  const dir = getDirection(locale === "ar" ? "ar" : "en");
  const rtl = dir === "rtl";
  const num = (value: number) => formatNumber(value, locale);
  const uid = useId();

  const total = photos.length;
  const [index, setIndex] = useState(0);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const many = total > 1;

  const go = (step: 1 | -1) => setIndex((i) => (i + step + total) % total);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (!many || e.altKey || e.ctrlKey || e.metaKey) return;
    // The key points at the button on that side: in RTL "next" is on the left.
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    go((e.key === "ArrowLeft") === rtl ? 1 : -1);
  }

  function onTouchStart(e: TouchEvent<HTMLDivElement>) {
    const p = e.touches[0];
    touch.current = e.touches.length === 1 && p ? { x: p.clientX, y: p.clientY } : null;
  }

  function onTouchEnd(e: TouchEvent<HTMLDivElement>) {
    const start = touch.current;
    touch.current = null;
    const p = e.changedTouches[0];
    if (!many || !start || !p) return;
    const dx = p.clientX - start.x;
    const dy = p.clientY - start.y;
    if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) <= Math.abs(dy)) return; // a tap or a scroll
    // Swiping left pulls in the photo on the right: "next" in LTR, "previous" in RTL.
    go((dx < 0) === rtl ? -1 : 1);
  }

  const shown = new Set(many ? [index, (index + 1) % total, (index - 1 + total) % total] : [0]);

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label={label ?? t("label")}
      aria-describedby={many ? `${uid}-hint` : undefined}
      tabIndex={many ? 0 : undefined}
      dir={dir}
      onKeyDown={onKeyDown}
      className="gallery"
    >
      {many && (
        <p id={`${uid}-hint`} className="sr-only">
          {t("hint")}
        </p>
      )}
      <div className="gallery-frame" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {photos.map((src, i) => {
          if (!shown.has(i)) return null;
          const current = i === index;
          const n = num(i + 1);
          const of = num(total);
          return (
            <div
              key={`${i}-${src}`}
              role="group"
              aria-roledescription="slide"
              aria-label={t("slide", { n, total: of })}
              aria-hidden={!current || undefined}
              className={current ? "gallery-slide is-current" : "gallery-slide"}
            >
              <SiteImage
                src={src}
                alt={many ? t("alt", { n, total: of, title }) : title}
                fill
                sizes={sizes}
                loading={loading === "eager" || (loading === "first-eager" && i === 0) ? "eager" : "lazy"}
                fetchPriority={highPriority && i === 0 ? "high" : undefined}
              />
            </div>
          );
        })}
        {many && (
          <>
            <button type="button" className="gallery-nav prev" aria-label={t("previous")} onClick={() => go(-1)}>
              <Chevron />
            </button>
            <button type="button" className="gallery-nav next" aria-label={t("next")} onClick={() => go(1)}>
              <Chevron />
            </button>
          </>
        )}
      </div>
      {many && (
        <p className="gallery-count" aria-live="polite" aria-atomic="true">
          <span className="sr-only">{t("slide", { n: num(index + 1), total: num(total) })}</span>
          <span aria-hidden>{t("counter", { n: num(index + 1), total: num(total) })}</span>
        </p>
      )}
    </div>
  );
}
