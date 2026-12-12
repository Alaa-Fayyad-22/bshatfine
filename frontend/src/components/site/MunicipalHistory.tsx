"use client";

import { useEffect, useRef, useState } from "react";

// Everything is already in the language and digits of the page.
export type MunicipalTermItem = {
  id: string;
  year: string; // the big faint start year behind the row
  period: string; // "1963 – 1998", "2025 – today"
  president: string;
  committee: boolean;
  highlight: string | null; // the first achievement
  note: string | null;
  achievements: string[];
  members: { name: string; role: string | null }[];
};

export type MunicipalHistoryLabels = {
  list: string;
  committee: string;
  achievements: string;
  noAchievements: string;
  members: string;
  close: string;
};

// "Municipal history" on the Municipality page: one row per council term or
// committee (committees indented under the council they ran beside), each a
// button that opens a details drawer.
//
// Scroll reveal: rows below the screen are hidden (opacity and a small slide:
// their space is kept, so nothing moves) and appear one after another as they
// are reached; scrolling back up hides them again as they leave at the bottom.
// No scroll handler, one IntersectionObserver. Without JavaScript, and with
// reduced motion, every row is simply shown.
//
// The drawer is a native modal <dialog>: the rest of the page is inert while
// it is open (focus stays inside), Esc closes it, so do the close button and
// a press on the backdrop; focus goes back to the row, and the page behind
// does not scroll.
export function MunicipalHistory({
  items,
  labels,
  rowLabels,
}: {
  items: MunicipalTermItem[];
  labels: MunicipalHistoryLabels;
  rowLabels: string[];
}) {
  const listRef = useRef<HTMLOListElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const returnRef = useRef<HTMLButtonElement | null>(null);
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  // ---------- scroll reveal ----------
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rows = Array.from(list.children) as HTMLElement[];

    // Rows already on screen stay as they are (no flash); the rest wait.
    for (const row of rows) {
      const r = row.getBoundingClientRect();
      if (r.top < window.innerHeight && r.bottom > 0) row.dataset.shown = "";
    }
    list.dataset.armed = "";

    const STEP = 90; // ms between rows appearing together
    const hide = (row: HTMLElement) => {
      row.style.transitionDelay = "";
      delete row.dataset.shown;
    };
    const io = new IntersectionObserver(
      (entries) => {
        const appearing: HTMLElement[] = [];
        for (const entry of entries) {
          const row = entry.target as HTMLElement;
          // The list itself: once all of it is below the screen (a jump back
          // up, past rows that were above it, reports nothing for them), every
          // row waits again.
          if (row === list) {
            if (!entry.isIntersecting && entry.boundingClientRect.top >= (entry.rootBounds?.bottom ?? window.innerHeight)) {
              rows.forEach(hide);
            }
            continue;
          }
          if (entry.isIntersecting) {
            if (!("shown" in row.dataset)) appearing.push(row);
          } else if (entry.boundingClientRect.top >= (entry.rootBounds?.bottom ?? window.innerHeight)) {
            // Left at the bottom (scrolling back up): hide again, at once.
            hide(row);
          }
        }
        appearing.sort((a, b) => rows.indexOf(a) - rows.indexOf(b));
        appearing.forEach((row, k) => {
          row.style.transitionDelay = `${k * STEP}ms`;
          row.dataset.shown = "";
        });
      },
      // A row counts as reached once a little of it is on screen.
      { rootMargin: "0px 0px -8% 0px", threshold: 0 },
    );
    for (const row of rows) io.observe(row);
    io.observe(list);
    return () => {
      io.disconnect();
      delete list.dataset.armed;
    };
  }, [items.length]);

  // ---------- drawer ----------
  useEffect(() => {
    const dialog = dialogRef.current;
    if (openIndex === null || !dialog) return;
    if (!dialog.open) dialog.showModal();
    // The drawer's own top, not the close button, so screen readers start at the title.
    dialog.querySelector<HTMLElement>("[data-drawer-start]")?.focus();

    const html = document.documentElement;
    const body = document.body;
    const previous = { html: html.style.overflow, body: body.style.overflow, gutter: html.style.scrollbarGutter };
    if (window.innerWidth > html.clientWidth) html.style.scrollbarGutter = "stable";
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";

    const onClose = () => setOpenIndex(null);
    dialog.addEventListener("close", onClose);
    return () => {
      dialog.removeEventListener("close", onClose);
      html.style.overflow = previous.html;
      body.style.overflow = previous.body;
      html.style.scrollbarGutter = previous.gutter;
    };
  }, [openIndex]);

  // Back to the row once the drawer is gone.
  useEffect(() => {
    if (openIndex !== null) return;
    const row = returnRef.current;
    if (row) {
      returnRef.current = null;
      row.focus({ preventScroll: true });
    }
  }, [openIndex]);

  const close = () => dialogRef.current?.close();
  const term = openIndex === null ? null : items[openIndex];
  const titleId = "mh-drawer-title";

  return (
    <>
      <ol ref={listRef} className="mh-list" aria-label={labels.list}>
        {items.map((item, i) => (
          <li key={item.id} className="mh-item" data-committee={item.committee || undefined}>
            <button
              type="button"
              className="mh-row"
              aria-haspopup="dialog"
              aria-label={rowLabels[i]}
              onClick={(e) => {
                returnRef.current = e.currentTarget;
                setOpenIndex(i);
              }}
            >
              <span className="mh-year" aria-hidden="true">
                {item.year}
              </span>
              {item.committee && <span className="mh-branch" aria-hidden="true" />}
              <span className="mh-body">
                {item.committee && <span className="mh-kind">{labels.committee}</span>}
                <span className="mh-name">{item.president}</span>
                {item.highlight && <span className="mh-hl">{item.highlight}</span>}
                <span className="mh-period">{item.period}</span>
              </span>
              <svg className="mh-chev" aria-hidden="true" viewBox="0 0 24 24" width="22" height="22">
                <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="1.6" />
              </svg>
            </button>
          </li>
        ))}
      </ol>

      <dialog
        ref={dialogRef}
        className="mh-drawer"
        aria-labelledby={titleId}
        // A press on the backdrop (the dialog itself, outside its panel) closes it.
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        {term && (
          <div className="mh-panel">
            <div className="mh-drawer-head">
              <div tabIndex={-1} data-drawer-start className="mh-drawer-start">
                <span className="mh-period">{term.period}</span>
                {term.committee && <span className="mh-kind">{labels.committee}</span>}
                <h3 id={titleId} className="mh-drawer-title">
                  {term.president}
                </h3>
              </div>
              <button type="button" className="mh-close" onClick={close} aria-label={labels.close}>
                <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22">
                  <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="1.6" />
                </svg>
              </button>
            </div>
            {term.note && <p className="mh-note">{term.note}</p>}
            <section className="mh-sec" aria-labelledby="mh-drawer-ach">
              <h4 id="mh-drawer-ach">{labels.achievements}</h4>
              {term.achievements.length > 0 ? (
                <ul className="mh-ach">
                  {term.achievements.map((a, k) => (
                    <li key={k}>{a}</li>
                  ))}
                </ul>
              ) : (
                <p className="mh-none">{labels.noAchievements}</p>
              )}
            </section>
            {/* No heading at all when there are no members to show. */}
            {term.members.length > 0 && (
              <section className="mh-sec" aria-labelledby="mh-drawer-mem">
                <h4 id="mh-drawer-mem">{labels.members}</h4>
                <ul className="mh-mem">
                  {term.members.map((m, k) => (
                    <li key={k}>
                      <span className="n">{m.name}</span>
                      {m.role && <span className="r">{m.role}</span>}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}
