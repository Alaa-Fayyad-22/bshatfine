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
// crossing the middle of the screen. The panel only repeats the list, so it is
// hidden from screen readers. Without JavaScript it shows the first entry.
//
// No scroll handler: an IntersectionObserver whose box is a thin band across
// the middle of the viewport. The items touch each other, so while the list is
// there one of them is always in the band. React renders only when the active
// item changes.
export function MukhtarTimeline({ items }: { items: MukhtarItem[] }) {
  // `step`: which way the counter last moved (0: not yet, so no animation).
  const [{ index, step }, setActive] = useState<{ index: number; step: -1 | 0 | 1 }>({ index: 0, step: 0 });
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const rows = Array.from(list.children);
    const inBand = new Set<number>();

    const update = () => {
      let next: number;
      if (inBand.size > 0) {
        next = Math.max(...inBand);
      } else {
        // The middle of the screen is above or below the list.
        const { top, bottom } = list.getBoundingClientRect();
        const middle = window.innerHeight / 2;
        if (top > middle) next = 0;
        else if (bottom < middle) next = rows.length - 1;
        else return;
      }
      setActive((a) => (a.index === next ? a : { index: next, step: next > a.index ? 1 : -1 }));
    };

    const band = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const i = rows.indexOf(entry.target);
          if (entry.isIntersecting) inBand.add(i);
          else inBand.delete(i);
        }
        update();
      },
      { rootMargin: "-49.5% 0px -49.5% 0px" },
    );
    rows.forEach((row) => band.observe(row));

    // A jump over the whole list (End key, Back) touches no item. The list
    // coming into view again is when the panel can be seen, so look then.
    const view = new IntersectionObserver(update);
    view.observe(list);

    return () => {
      band.disconnect();
      view.disconnect();
    };
  }, [items.length]);

  const active = items[index];
  const motion = step === 0 ? undefined : step > 0 ? "fwd" : "back";

  return (
    <div className="mukhtars">
      <div className="mukhtars-panel" aria-hidden="true">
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
