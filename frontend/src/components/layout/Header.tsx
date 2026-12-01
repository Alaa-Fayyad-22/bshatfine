"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { isNavItemActive, navItems } from "@/config/navigation";
import { Link, usePathname } from "@/i18n/navigation";
import { BurgerLines, MenuSheet, type SheetPhase } from "./MenuSheet";

// Same width as the slide-down in globals.css (.msheet-panel).
const CLOSE_MS = 260;
const REDUCED_CLOSE_MS = 160;
// Phones and tablets: below this scroll the header is transparent, above it frosted.
const FROST_AT = 24;
const MOBILE_QUERY = "(max-width: 900px)";

// The header of the approved design: it lies on top of the hero photo (every
// public page starts with one). Wide screens show the links inline (.mainnav).
// Below 901px they are hidden and the Menu button opens a bottom sheet
// (MenuSheet). While the sheet is open the page behind cannot scroll, and it
// closes with its X, the backdrop, Escape, a swipe down, the phone's Back
// gesture, a link, or when the window grows to the wide layout; focus then
// returns to the Menu button.
//
// Back gesture: opening pushes a history entry for the same URL, so Back only
// closes the sheet. Closing it any other way goes back over that entry, and a
// menu link navigates with `replace` over it, so no extra entry is left.
//
// Phones and tablets only (CSS, max-width 900px): the header sticks to the top
// of the screen (the urgent banner above it scrolls away), the language links
// live in the sheet instead, the Menu button is a burger, and after 24px of
// scrolling the header gets a frosted dark-pine background and shrinks to a
// 64px bar with a 44px logo (`scrolled`; transforms only, see globals.css).
export function Header() {
  const t = useTranslations("Nav");
  const th = useTranslations("Header");
  const locale = useLocale();
  const pathname = usePathname();

  const [phase, setPhase] = useState<SheetPhase | "closed">("closed");
  const shown = phase !== "closed";
  const buttonRef = useRef<HTMLButtonElement>(null);
  // True while the sheet's own history entry is the current one.
  const pushedRef = useRef(false);

  // Navigating to another page closes the sheet (state adjusted while rendering).
  const [prevPathname, setPrevPathname] = useState(pathname);
  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    setPhase("closed");
  }

  const openMenu = () => {
    window.history.pushState({ bshMenu: true }, "");
    pushedRef.current = true;
    setPhase("open");
  };

  const closeMenu = useCallback(() => {
    setPhase((p) => (p === "open" ? "closing" : p));
    if (pushedRef.current) {
      pushedRef.current = false;
      window.history.back();
    }
  }, []);

  // A menu link replaces the sheet's history entry with the new page.
  const onNavigate = useCallback(() => {
    pushedRef.current = false;
    setPhase((p) => (p === "open" ? "closing" : p));
  }, []);

  // Frosted background once the page has scrolled (phones and tablets only).
  // A passive listener; the class is set at most once per frame.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY);
    let frame = 0;
    const update = () => {
      frame = 0;
      setScrolled(mq.matches && window.scrollY > FROST_AT);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    mq.addEventListener("change", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      mq.removeEventListener("change", schedule);
    };
  }, []);

  // The slide-down ends: remove the sheet.
  useEffect(() => {
    if (phase !== "closing") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => setPhase("closed"), reduced ? REDUCED_CLOSE_MS : CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (!shown) return;

    // Scroll lock. The page keeps its scrollbar's space (scrollbar-gutter), so
    // nothing moves sideways on screens that have a visible scrollbar.
    const html = document.documentElement;
    const body = document.body;
    const previous = { html: html.style.overflow, body: body.style.overflow, gutter: html.style.scrollbarGutter };
    if (window.innerWidth > html.clientWidth) html.style.scrollbarGutter = "stable";
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";

    // Back gesture (or our own history.back()): close.
    const onPopState = () => {
      pushedRef.current = false;
      setPhase((p) => (p === "open" ? "closing" : p));
    };

    // Growing to the wide layout (rotating a tablet, resizing a window): the
    // sheet does not exist there, so it goes at once.
    const mq = window.matchMedia("(min-width: 901px)");
    const onChange = (e: MediaQueryListEvent) => {
      if (!e.matches) return;
      setPhase("closed");
      if (pushedRef.current) {
        pushedRef.current = false;
        window.history.back();
      }
    };

    window.addEventListener("popstate", onPopState);
    mq.addEventListener("change", onChange);
    const returnTo = buttonRef.current;
    return () => {
      html.style.overflow = previous.html;
      body.style.overflow = previous.body;
      html.style.scrollbarGutter = previous.gutter;
      window.removeEventListener("popstate", onPopState);
      mq.removeEventListener("change", onChange);
      returnTo?.focus({ preventScroll: true });
    };
  }, [shown]);

  return (
    <header className={scrolled ? "site-header scrolled" : "site-header"}>
      <div className="wrap">
        <Link className="brand" href="/">
          <Image
            src="/images/logo-white.png"
            alt={th("logoAlt")}
            width={648}
            height={275}
            sizes="170px"
            // Always at the top of the page: load it at once, not lazily, but
            // with low priority so it never competes with the hero photo (the
            // page's LCP). "low" also stops React from preloading it in <head>.
            loading="eager"
            fetchPriority="low"
            style={{ height: 72, width: "auto" }}
          />
        </Link>

        <nav className="mainnav" id="mainnav" aria-label={th("mainNav")}>
          {navItems.map((item) => {
            const active = isNavItemActive(pathname, item);
            return (
              <Link
                key={item.key}
                href={item.href}
                className={active ? "active" : undefined}
                aria-current={active ? "page" : undefined}
              >
                {t(item.key)}
              </Link>
            );
          })}
        </nav>

        <div className="tools">
          {/* Both languages are always shown; the current one is underlined.
              The other one opens the same page in that language. */}
          <Link
            href={pathname}
            locale="ar"
            lang="ar"
            hrefLang="ar"
            className={locale === "ar" ? "current" : undefined}
            aria-current={locale === "ar" ? "true" : undefined}
          >
            عربي
          </Link>
          <span aria-hidden="true" style={{ opacity: 0.6 }}>
            /
          </span>
          <Link
            href={pathname}
            locale="en"
            lang="en"
            hrefLang="en"
            className={locale === "en" ? "current" : undefined}
            aria-current={locale === "en" ? "true" : undefined}
          >
            EN
          </Link>
          {/* While the sheet is open this button is hidden and the sheet shows
              the same button, as an X, in the same place above its backdrop
              (its close control). So there is only ever one X. */}
          <button
            ref={buttonRef}
            type="button"
            className={shown ? "menu-btn under-sheet" : "menu-btn"}
            aria-label={th("openMenu")}
            aria-expanded={phase === "open"}
            aria-controls="menu-sheet"
            aria-haspopup="dialog"
            onClick={() => phase === "closed" && openMenu()}
          >
            <BurgerLines />
          </button>
        </div>
      </div>

      {shown && <MenuSheet phase={phase} onClose={closeMenu} onNavigate={onNavigate} anchorRef={buttonRef} />}
    </header>
  );
}
