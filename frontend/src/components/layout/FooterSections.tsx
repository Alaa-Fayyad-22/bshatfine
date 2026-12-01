"use client";

import { useEffect } from "react";

// Same breakpoint as the phone footer in globals.css.
const PHONE_QUERY = "(max-width: 599px)";

// The footer's <details> sections (Footer.tsx) arrive open from the server.
// Phones: closed once hydrated, and each opens and closes on its own (tap,
// Enter or Space on its heading: native <details>). Tablets and wide screens:
// always open; the heading is not a button there (out of the Tab order, and
// a toggle is undone). Crossing the breakpoint (rotating a tablet, resizing)
// applies the other mode. Renders nothing.
export function FooterSections() {
  useEffect(() => {
    const mq = window.matchMedia(PHONE_QUERY);
    const sections = () => document.querySelectorAll<HTMLDetailsElement>("footer details.fsec");

    const apply = () => {
      for (const d of sections()) {
        d.open = !mq.matches;
        const summary = d.querySelector("summary");
        if (!summary) continue;
        if (mq.matches) summary.removeAttribute("tabindex");
        else summary.tabIndex = -1;
      }
    };
    // "toggle" does not bubble: listen in the capture phase.
    const keepOpen = (e: Event) => {
      const d = e.target;
      if (!mq.matches && d instanceof HTMLDetailsElement && d.matches("footer details.fsec") && !d.open) d.open = true;
    };

    apply();
    mq.addEventListener("change", apply);
    document.addEventListener("toggle", keepOpen, true);
    return () => {
      mq.removeEventListener("change", apply);
      document.removeEventListener("toggle", keepOpen, true);
    };
  }, []);

  return null;
}
