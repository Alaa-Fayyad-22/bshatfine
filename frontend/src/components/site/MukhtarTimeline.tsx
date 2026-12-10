"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

// Everything is already in the language and digits of the page.
export type MukhtarItem = {
  year: string; // the big year
  since: string | null; // "– today", only for the mukhtar in office
  period: string; // "1955–1977", or the single year
  name: string;
  id?: string; // the target of the "Current mukhtar" link
};

// The "year counter" of the Municipality page: the list of mukhtars, and a
// sticky panel (a compact band on phones) with the year and name of the one
// level with the panel's centre (phones: the middle of the screen). The panel only repeats the list, so it is
// hidden from screen readers. Without JavaScript it shows the first entry.
//
// No scroll handler: an IntersectionObserver whose box is a thin band across
// that line. The items touch each other, so while the list is
// there one of them is always in the band. React renders only when the active
// item changes.
export function MukhtarTimeline({ items }: { items: MukhtarItem[] }) {
  // `step`: which way the counter last moved (0: not yet, so no animation).
  const [{ index, step }, setActive] = useState<{ index: number; step: -1 | 0 | 1 }>({ index: 0, step: 0 });
  const listRef = useRef<HTMLOListElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = listRef.current;
    const panel = panelRef.current;
    if (!list || !panel) return;
    const rows = Array.from(list.children);
    const inBand = new Set<number>();

    // From 768px the panel fills the screen below its sticky offset, and its
    // centre is the line. On phones the line is the middle of the screen.
    const wide = window.matchMedia("(min-width: 768px)");
    const offset = () => (wide.matches ? parseFloat(getComputedStyle(panel).top) || 0 : 0);

    const update = () => {
      let next: number;
      if (inBand.size > 0) {
        next = Math.max(...inBand);
      } else {
        // The line is above or below the items (the list may have padding).
        const line = (window.innerHeight + offset()) / 2;
        if (rows[0].getBoundingClientRect().top > line) next = 0;
        else if (rows[rows.length - 1].getBoundingClientRect().bottom < line) next = rows.length - 1;
        else return;
      }
      setActive((a) => (a.index === next ? a : { index: next, step: next > a.index ? 1 : -1 }));
    };

    // rootMargin cannot mix % and px, so on wide screens the band is in px and
    // is set up again when the window's size changes it.
    let band: IntersectionObserver | null = null;
    let margin = "";
    const setBand = () => {
      let wanted = "-49.5% 0px -49.5% 0px";
      if (wide.matches) {
        const line = Math.round((window.innerHeight + offset()) / 2);
        wanted = `${2 - line}px 0px ${line + 2 - window.innerHeight}px 0px`;
      }
      if (wanted === margin) return;
      margin = wanted;
      band?.disconnect();
      inBand.clear();
      band = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const i = rows.indexOf(entry.target);
            if (entry.isIntersecting) inBand.add(i);
            else inBand.delete(i);
          }
          update();
        },
        { rootMargin: wanted },
      );
      for (const row of rows) band.observe(row);
    };
    setBand();
    window.addEventListener("resize", setBand);

    // A jump over the whole list (End key, Back) touches no item. The list
    // coming into view again is when the panel can be seen, so look then.
    const view = new IntersectionObserver(update);
    view.observe(list);

    return () => {
      window.removeEventListener("resize", setBand);
      band?.disconnect();
      view.disconnect();
    };
  }, [items.length]);

  const active = items[index];
  const motion = step === 0 ? undefined : step > 0 ? "fwd" : "back";

  return (
    <div className="mukhtars">
      <div ref={panelRef} className="mukhtars-panel" aria-hidden="true">
        {/* A new key per entry restarts the short fade and slide. */}
        <div key={index} className="mukhtars-now" data-motion={motion}>
          <span className="mukhtars-year">
            {active.year}
            {active.since && <small>{active.since}</small>}
          </span>
          <span className="mukhtars-name">{active.name}</span>
        </div>
        <span className="mukhtars-bar">
          <span style={{ "--progress": (index + 1) / items.length } as CSSProperties} />
        </span>
      </div>

      <ol ref={listRef} className="mukhtars-list">
        {items.map((item, i) => (
          <li key={item.period} id={item.id} data-active={i === index || undefined}>
            <span className="p">{item.period}</span>
            <span className="n">{item.name}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
