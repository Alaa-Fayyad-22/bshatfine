"use client";

import { useEffect, useLayoutEffect, useRef, type MouseEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import { isNavItemActive, navItems, type NavKey } from "@/config/navigation";
import { Link, usePathname } from "@/i18n/navigation";
import { getDirection, routing, type Locale } from "@/i18n/routing";

// The phone/tablet menu (below 901px, where the header's Menu button shows): a
// bottom sheet with a grid of section tiles, a few rows and the two languages.
// Header owns the open/closing state and the history entry; this component
// draws the sheet and handles focus, keys and the swipe down. It is rendered
// only while open (never on wide screens, where .mainnav is shown inline).

export type SheetPhase = "open" | "closing";

type Props = {
  phase: SheetPhase;
  // Close the sheet (and drop the history entry it pushed).
  onClose: () => void;
  // A menu link is navigating; it replaces the sheet's history entry.
  onNavigate: () => void;
  // The header's menu button: the sheet's close button is drawn exactly over it.
  anchorRef: RefObject<HTMLButtonElement | null>;
};

// The three lines of the menu button; they turn into an X (globals.css,
// .burger): the header's button shows them as a burger, the sheet's close
// button (drawn over it while open) as an X.
export function BurgerLines() {
  return (
    <span className="burger" aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

// The sections shown as tiles; any other header item becomes a row below them.
const TILE_KEYS: readonly NavKey[] = ["discover", "municipality", "services", "news", "events", "notices"];

// Same line drawings as the home page quick bar (24x24, round strokes); they
// take the text colour so the current tile can turn them white.
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const ICONS: Partial<Record<NavKey, ReactNode>> = {
  // Compass
  discover: (
    <Icon>
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" />
    </Icon>
  ),
  // Town hall: pediment, columns, base
  municipality: (
    <Icon>
      <path d="M3 9l9-5 9 5z" />
      <path d="M5 9v9M9.5 9v9M14.5 9v9M19 9v9" />
      <path d="M3 21h18M4 18h16" />
    </Icon>
  ),
  // Document (home quick bar: forms)
  services: (
    <Icon>
      <path d="M7 3h7l5 5v13H7z" />
      <path d="M14 3v5h5" />
    </Icon>
  ),
  // Newspaper
  news: (
    <Icon>
      <path d="M4 5h13v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
      <path d="M17 9h3v10a2 2 0 0 1-2 2" />
      <path d="M7 9h7M7 13h7M7 17h4" />
    </Icon>
  ),
  // Calendar (home quick bar: events)
  events: (
    <Icon>
      <rect x="3" y="5" width="18" height="16" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </Icon>
  ),
  // Megaphone (home quick bar: notices)
  notices: (
    <Icon>
      <path d="M4 9v6h3l6 4V5L7 9z" />
      <path d="M17 9a4 4 0 0 1 0 6" />
    </Icon>
  ),
};

const under = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

const FOCUSABLE = "a[href], button:not([disabled])";

export function MenuSheet({ phase, onClose, onNavigate, anchorRef }: Props) {
  const t = useTranslations("MobileMenu");
  const tn = useTranslations("Nav");
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const sheetRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<HTMLDivElement>(null);
  const firstRef = useRef<HTMLAnchorElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // The close button sits exactly where the header's menu button is (that one
  // is hidden meanwhile), so the burger seems to turn into an X above the
  // backdrop. Placed before the first paint, and again on resize. Without the
  // header button (never expected) the CSS default corner applies.
  useLayoutEffect(() => {
    const place = () => {
      const anchor = anchorRef.current?.getBoundingClientRect();
      const close = closeRef.current;
      if (!close || !anchor || anchor.width === 0) return;
      // Physical shorthand: overrides the CSS corner in both directions.
      close.style.inset = `${anchor.top}px auto auto ${anchor.left}px`;
      close.style.width = `${anchor.width}px`;
      close.style.height = `${anchor.height}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [anchorRef]);

  const rows = [
    ...navItems.filter((i) => !TILE_KEYS.includes(i.key)).map((i) => ({ href: i.href, label: tn(i.key) })),
    { href: "/report", label: t("report") },
  ];
  const rowActive = rows.some((r) => under(pathname, r.href));
  const tiles = navItems.filter((i) => TILE_KEYS.includes(i.key));

  // A link to the page already shown only closes the sheet; any other link
  // navigates with `replace`, which takes the place of the sheet's history
  // entry, so Back afterwards goes to the page before, not to this one again.
  function onLink(e: MouseEvent<HTMLAnchorElement>, href: string, target: Locale = locale) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (href === pathname && target === locale) {
      e.preventDefault();
      onClose();
      return;
    }
    onNavigate();
  }

  // Focus the first tile; Escape closes; Tab stays inside the sheet.
  useEffect(() => {
    firstRef.current?.focus({ preventScroll: true });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== "Tab") return;
      const panel = sheetRef.current;
      const focusable = Array.from(panel?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
      if (!panel || focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (!panel.contains(active)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // Swipe down to close: drag the handle, or the panel when its content is
  // scrolled to the top. More than 80px, or a quick flick, closes it; less
  // springs back. touchmove must be non-passive to keep the page still.
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    let start: { y: number; t: number } | null = null;
    let dragging = false;
    let samples: { y: number; t: number }[] = [];

    const reset = () => {
      start = null;
      dragging = false;
      samples = [];
    };
    const onStart = (e: TouchEvent) => {
      reset();
      if (e.touches.length !== 1) return;
      const onHandle = handleRef.current?.contains(e.target as Node) ?? false;
      if (!onHandle && panel.scrollTop > 0) return;
      const y = e.touches[0].clientY;
      start = { y, t: e.timeStamp };
      samples = [start];
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const y = e.touches[0].clientY;
      const dy = y - start.y;
      if (!dragging) {
        if (dy < -4) {
          reset(); // scrolling up through the menu: leave it to the browser
          return;
        }
        if (dy > 4) dragging = true;
      }
      if (e.cancelable) e.preventDefault();
      if (!dragging) return;
      samples.push({ y, t: e.timeStamp });
      samples = samples.filter((s) => e.timeStamp - s.t <= 100);
      panel.style.transition = "none";
      panel.style.transform = `translateY(${Math.max(0, dy)}px)`;
    };
    const onEnd = () => {
      if (!start || !dragging) {
        reset();
        return;
      }
      const lastS = samples[samples.length - 1];
      const firstS = samples[0];
      const dy = lastS.y - start.y;
      const velocity = lastS.t > firstS.t ? (lastS.y - firstS.y) / (lastS.t - firstS.t) : 0;
      panel.style.transition = "";
      if (dy > 80 || (velocity > 0.5 && dy > 20)) {
        // Slide the rest of the way down from where the finger left it.
        panel.style.transform = "translateY(100%)";
        onClose();
      } else {
        panel.style.transform = "";
      }
      reset();
    };
    const onCancel = () => {
      panel.style.transition = "";
      panel.style.transform = "";
      reset();
    };

    panel.addEventListener("touchstart", onStart, { passive: true });
    panel.addEventListener("touchmove", onMove, { passive: false });
    panel.addEventListener("touchend", onEnd);
    panel.addEventListener("touchcancel", onCancel);
    return () => {
      panel.removeEventListener("touchstart", onStart);
      panel.removeEventListener("touchmove", onMove);
      panel.removeEventListener("touchend", onEnd);
      panel.removeEventListener("touchcancel", onCancel);
    };
  }, [onClose]);

  return createPortal(
    // The dialog is the whole sheet: the panel and, above the backdrop where
    // the header's menu button is, the close button (the burger as an X).
    <div
      ref={sheetRef}
      className="msheet"
      data-state={phase}
      dir={getDirection(locale)}
      lang={locale}
      id="menu-sheet"
      role="dialog"
      aria-modal="true"
      aria-label={t("label")}
    >
      <div className="msheet-backdrop" aria-hidden="true" onClick={onClose} />
      <div ref={panelRef} className="msheet-panel">
        <div ref={handleRef} className="msheet-handle" aria-hidden="true">
          <span />
        </div>

        <nav aria-label={t("label")}>
          <ul className="msheet-tiles">
            {tiles.map((item, i) => {
              const active = !rowActive && isNavItemActive(pathname, item);
              return (
                <li key={item.key}>
                  <Link
                    ref={i === 0 ? firstRef : undefined}
                    href={item.href}
                    replace
                    className={active ? "msheet-tile current" : "msheet-tile"}
                    aria-current={active ? "page" : undefined}
                    onClick={(e) => onLink(e, item.href)}
                  >
                    {ICONS[item.key]}
                    <span>{tn(item.key)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>

          <ul className="msheet-rows">
            {rows.map((row) => {
              const active = under(pathname, row.href);
              return (
                <li key={row.href}>
                  <Link
                    href={row.href}
                    replace
                    className="msheet-row"
                    aria-current={active ? "page" : undefined}
                    onClick={(e) => onLink(e, row.href)}
                  >
                    <span>{row.label}</span>
                    {/* Points to the reading end: flipped in Arabic (CSS). */}
                    <svg className="msheet-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M9 5l7 7-7 7" />
                    </svg>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Same logic as LocaleSwitcher: the same page in the other language. */}
        <div className="msheet-lang" role="group" aria-label={t("language")}>
          {routing.locales.map((l) => (
            <Link
              key={l}
              href={pathname}
              locale={l}
              lang={l}
              hrefLang={l}
              replace
              className={l === locale ? "msheet-pill current" : "msheet-pill"}
              aria-current={l === locale ? "true" : undefined}
              onClick={(e) => onLink(e, pathname, l)}
            >
              {t(`lang.${l}`)}
            </Link>
          ))}
        </div>
      </div>

      {/* Last in the Tab order: focus starts on the first tile, and Tab
          reaches Close after the menu. */}
      <button
        ref={closeRef}
        type="button"
        className="msheet-close"
        aria-label={t("close")}
        aria-expanded={phase === "open"}
        aria-controls="menu-sheet"
        onClick={onClose}
      >
        <BurgerLines />
      </button>
    </div>,
    document.body,
  );
}
