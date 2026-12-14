"use client";

import { Fragment, useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { flushSync } from "react-dom";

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
//
// Opening and closing are CSS transitions driven by data-state on the dialog
// (closed | opening | open | closing; the styles are in globals.css):
// showModal() in the hidden state, the slide in starts two frames later (so it
// always runs), the content reveals one item after another (data-reveal);
// closing slides out first and only then calls close(). The page is locked
// without moving: html and body overflow hidden (no position:fixed trick),
// a stable scrollbar gutter, smooth scrolling off meanwhile, focus moved with
// preventScroll, and the exact scroll position put back.

type Phase = "closed" | "opening" | "open" | "closing";

type ScrollLock = {
  x: number;
  y: number;
  htmlOverflow: string;
  bodyOverflow: string;
  gutter: string;
  anchor: string;
  behavior: string;
};

// Must match globals.css (.mh-drawer): the slide out is 210ms, the slide in 310ms.
const CLOSE_FALLBACK_MS = 260;
const OPEN_FALLBACK_MS = 400;
// The reveal: the first item 160ms after the slide starts, then one every 45ms,
// the steps shrinking so the last one starts by 620ms (+280ms = in by ~900ms).
const REVEAL_FIRST_MS = 160;
const REVEAL_STEP_MS = 45;
const REVEAL_SPAN_MS = 460;

// html's own scroll-behavior and overflow-anchor while they wait (two frames)
// to be put back after a close.
let pendingRestore: { behavior: string; anchor: string } | null = null;

function lockScroll(lockRef: RefObject<ScrollLock | null>, pausedRef: RefObject<boolean>) {
  if (lockRef.current) return;
  const html = document.documentElement;
  const body = document.body;
  lockRef.current = {
    x: window.scrollX,
    y: window.scrollY,
    htmlOverflow: html.style.overflow,
    bodyOverflow: body.style.overflow,
    gutter: html.style.scrollbarGutter,
    // Opened again before the last close had put them back: keep the originals.
    anchor: pendingRestore?.anchor ?? html.style.overflowAnchor,
    behavior: pendingRestore?.behavior ?? html.style.scrollBehavior,
  };
  pendingRestore = null;
  pausedRef.current = true;
  // Smooth scrolling (html) would animate any correction the browser makes.
  html.style.scrollBehavior = "auto";
  // Keep the scrollbar's place, so the page does not shift sideways.
  if (window.innerWidth > html.clientWidth) html.style.scrollbarGutter = "stable";
  // Chrome's scroll anchoring nudges the page by a pixel or two when the
  // root's overflow changes (with classic scrollbars); nothing moves, so off.
  html.style.overflowAnchor = "none";
  html.style.overflow = "hidden";
  body.style.overflow = "hidden";
}

function unlockScroll(
  lockRef: RefObject<ScrollLock | null>,
  pausedRef: RefObject<boolean>,
  resyncRef: RefObject<(() => void) | null>,
) {
  const lock = lockRef.current;
  if (!lock) return;
  lockRef.current = null;
  const html = document.documentElement;
  const body = document.body;
  html.style.overflow = lock.htmlOverflow;
  body.style.overflow = lock.bodyOverflow;
  html.style.scrollbarGutter = lock.gutter;
  if (window.scrollX !== lock.x || window.scrollY !== lock.y) {
    window.scrollTo({ left: lock.x, top: lock.y, behavior: "instant" });
  }
  // Smooth scrolling, scroll anchoring and the rows' reveal come back once the
  // page has settled.
  pendingRestore = { behavior: lock.behavior, anchor: lock.anchor };
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (lockRef.current) return; // opened again meanwhile
      pendingRestore = null;
      html.style.scrollBehavior = lock.behavior;
      html.style.overflowAnchor = lock.anchor;
      pausedRef.current = false;
      resyncRef.current?.();
    }),
  );
}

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
  const panelRef = useRef<HTMLDivElement>(null);
  const returnRef = useRef<HTMLButtonElement | null>(null);
  // The term shown in the drawer. It stays after closing (the closed dialog is
  // not rendered), so the content never disappears in the middle of the slide out.
  const [shownIndex, setShownIndex] = useState<number | null>(null);
  // New content nodes for every open and every swap: the reveal then always
  // starts from nodes that have only ever been hidden (WebKit can keep a reused
  // node's old "shown" style across a close, and it would snap in, not reveal).
  const [contentKey, setContentKey] = useState(0);

  // Drawer state, kept out of React so that the timing is exact:
  // closed -> (showModal, hidden) -> opening (slide in) -> open -> closing (slide out) -> close().
  const phaseRef = useRef<Phase>("closed");
  const seqRef = useRef(0); // bumps on every open/close, so a stale frame or timer does nothing
  const waitRef = useRef<(() => void) | null>(null);
  const lockRef = useRef<ScrollLock | null>(null);
  // The scroll reveal of the rows is paused while the drawer locks the page.
  const pausedRef = useRef(false);
  const resyncRef = useRef<(() => void) | null>(null);

  // ---------- scroll reveal ----------
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rows = Array.from(list.children) as HTMLElement[];
    const onScreen = (row: HTMLElement) => {
      const r = row.getBoundingClientRect();
      return r.top < window.innerHeight && r.bottom > 0;
    };

    // Rows already on screen stay as they are (no flash); the rest wait.
    for (const row of rows) {
      if (onScreen(row)) row.dataset.shown = "";
    }
    list.dataset.armed = "";

    const STEP = 90; // ms between rows appearing together
    const hide = (row: HTMLElement) => {
      row.style.transitionDelay = "";
      delete row.dataset.shown;
    };
    const show = (appearing: HTMLElement[]) => {
      appearing.sort((a, b) => rows.indexOf(a) - rows.indexOf(b));
      appearing.forEach((row, k) => {
        row.style.transitionDelay = `${k * STEP}ms`;
        row.dataset.shown = "";
      });
    };
    // After the drawer: any row reached meanwhile (a resize) shows. "Reached" as
    // for the observer below (its bottom 8% does not count), so a row that was
    // waiting just above the bottom edge keeps waiting.
    const reached = (row: HTMLElement) => {
      const r = row.getBoundingClientRect();
      return r.top < window.innerHeight * 0.92 && r.bottom > 0;
    };
    resyncRef.current = () => show(rows.filter((row) => !("shown" in row.dataset) && reached(row)));
    const io = new IntersectionObserver(
      (entries) => {
        // The drawer locks the page: nothing the lock does may hide or replay a row.
        if (pausedRef.current) return;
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
        show(appearing);
      },
      // A row counts as reached once a little of it is on screen.
      { rootMargin: "0px 0px -8% 0px", threshold: 0 },
    );
    for (const row of rows) io.observe(row);
    io.observe(list);
    return () => {
      io.disconnect();
      resyncRef.current = null;
      delete list.dataset.armed;
    };
  }, [items.length]);

  // ---------- drawer ----------
  const setPhase = (phase: Phase) => {
    phaseRef.current = phase;
    if (dialogRef.current) dialogRef.current.dataset.state = phase;
  };

  const cancelWait = () => {
    waitRef.current?.();
    waitRef.current = null;
  };

  // Calls done once the panel's own transition ends, or after ms at the latest.
  const afterPanelTransition = (ms: number, done: () => void) => {
    cancelWait();
    const panel = panelRef.current;
    let timer = 0;
    const finish = () => {
      cleanup();
      done();
    };
    const onEnd = (e: TransitionEvent) => {
      if (e.target === panel) finish();
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      panel?.removeEventListener("transitionend", onEnd);
      if (waitRef.current === cleanup) waitRef.current = null;
    };
    panel?.addEventListener("transitionend", onEnd);
    timer = window.setTimeout(finish, ms);
    waitRef.current = cleanup;
  };

  // The drawer's own top, not the close button, so screen readers start at the title.
  const focusStart = () =>
    dialogRef.current?.querySelector<HTMLElement>("[data-drawer-start]")?.focus({ preventScroll: true });

  // Renders the term i in new content nodes, hidden (no data-reveal), and has
  // the browser apply that hidden style now, so the reveal that follows always
  // transitions from it.
  const renderHidden = (i: number) => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    delete dialog.dataset.reveal;
    flushSync(() => {
      setShownIndex(i);
      setContentKey((k) => k + 1);
    });
  };
  const applyStyle = () => void panelRef.current?.offsetWidth;

  const finishClose = () => {
    const dialog = dialogRef.current;
    cancelWait();
    seqRef.current++;
    setPhase("closed");
    if (dialog) {
      delete dialog.dataset.reveal;
      if (dialog.open) dialog.close();
    }
    // Still locked here: focus goes back to the row, then the page is unlocked
    // at exactly the scroll position it had, all before the next paint.
    const row = returnRef.current;
    returnRef.current = null;
    row?.focus({ preventScroll: true });
    unlockScroll(lockRef, pausedRef, resyncRef);
  };

  const requestClose = () => {
    const phase = phaseRef.current;
    if (phase === "closed" || phase === "closing") return;
    seqRef.current++;
    setPhase("closing");
    afterPanelTransition(CLOSE_FALLBACK_MS, finishClose);
  };

  const openTerm = (i: number, row: HTMLButtonElement) => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const phase = phaseRef.current;
    if (phase === "closing") return; // a second open while it slides out
    returnRef.current = row;

    if (phase === "opening" || phase === "open") {
      // Already open: the new term in place, the panel stays; only the reveal plays.
      renderHidden(i);
      if (panelRef.current) panelRef.current.scrollTop = 0;
      applyStyle();
      dialog.dataset.reveal = "";
      focusStart();
      return;
    }

    renderHidden(i);
    lockScroll(lockRef, pausedRef);
    setPhase("closed"); // shown in its hidden place first
    if (!dialog.open) dialog.showModal();
    applyStyle();
    focusStart();

    const seq = ++seqRef.current;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (seqRef.current !== seq || !dialog.open) return;
        setPhase("opening");
        dialog.dataset.reveal = "";
        afterPanelTransition(OPEN_FALLBACK_MS, () => {
          if (seqRef.current === seq && phaseRef.current === "opening") setPhase("open");
        });
      }),
    );
  };

  // Leaving the page with the drawer open: give the page its scrolling back.
  useEffect(
    () => () => {
      waitRef.current?.();
      if (lockRef.current) unlockScroll(lockRef, pausedRef, resyncRef);
    },
    [],
  );

  const term = shownIndex === null ? null : items[shownIndex] ?? null;
  const titleId = "mh-drawer-title";

  // The content reveals in reading order, one item after another: period,
  // (committee), president, note, "Achievements", each achievement, "Members",
  // each member. Steps shrink for long terms so that all of it is in by ~900ms.
  let revealCount = 0;
  if (term) {
    revealCount =
      2 +
      (term.committee ? 1 : 0) +
      (term.note ? 1 : 0) +
      1 +
      Math.max(term.achievements.length, 1) +
      (term.members.length > 0 ? 1 + term.members.length : 0);
  }
  const revealStep = revealCount > 1 ? Math.min(REVEAL_STEP_MS, REVEAL_SPAN_MS / (revealCount - 1)) : 0;
  let revealNext = 0;
  const rv = () => ({ "--rv-d": `${Math.round(REVEAL_FIRST_MS + revealNext++ * revealStep)}ms` }) as CSSProperties;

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
              onClick={(e) => openTerm(i, e.currentTarget)}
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
        // Esc: slide out first, then close.
        onCancel={(e) => {
          e.preventDefault();
          requestClose();
        }}
        // Closed some other way (the browser may force a second Esc): tidy up at once.
        onClose={() => {
          if (phaseRef.current !== "closed") finishClose();
        }}
        // A press on the backdrop (outside the panel) closes it.
        onClick={(e) => {
          const t = e.target as HTMLElement;
          if (t === e.currentTarget || t.classList.contains("mh-scrim")) requestClose();
        }}
      >
        {/* Our own backdrop: the native ::backdrop cannot fade reliably in Safari. */}
        <div className="mh-scrim" aria-hidden="true" />
        {term && (
          <div ref={panelRef} className="mh-panel">
            <Fragment key={contentKey}>
              <div className="mh-drawer-head">
                <div tabIndex={-1} data-drawer-start className="mh-drawer-start">
                  <span className="mh-period mh-rv" style={rv()}>
                    {term.period}
                  </span>
                  {term.committee && (
                    <span className="mh-kind mh-rv" style={rv()}>
                      {labels.committee}
                    </span>
                  )}
                  <h3 id={titleId} className="mh-drawer-title mh-rv" style={rv()}>
                    {term.president}
                  </h3>
                </div>
                <button type="button" className="mh-close" onClick={requestClose} aria-label={labels.close}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22">
                    <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="1.6" />
                  </svg>
                </button>
              </div>
              {term.note && (
                <p className="mh-note mh-rv" style={rv()}>
                  {term.note}
                </p>
              )}
              <section className="mh-sec" aria-labelledby="mh-drawer-ach">
                <h4 id="mh-drawer-ach" className="mh-rv" style={rv()}>
                  {labels.achievements}
                </h4>
                {term.achievements.length > 0 ? (
                  <ul className="mh-ach">
                    {term.achievements.map((a, k) => (
                      <li key={k} className="mh-rv" style={rv()}>
                        {a}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mh-none mh-rv" style={rv()}>
                    {labels.noAchievements}
                  </p>
                )}
              </section>
              {/* No heading at all when there are no members to show. */}
              {term.members.length > 0 && (
                <section className="mh-sec" aria-labelledby="mh-drawer-mem">
                  <h4 id="mh-drawer-mem" className="mh-rv" style={rv()}>
                    {labels.members}
                  </h4>
                  <ul className="mh-mem">
                    {term.members.map((m, k) => (
                      <li key={k} className="mh-rv" style={rv()}>
                        <span className="n">{m.name}</span>
                        {m.role && <span className="r">{m.role}</span>}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </Fragment>
          </div>
        )}
      </dialog>
    </>
  );
}
