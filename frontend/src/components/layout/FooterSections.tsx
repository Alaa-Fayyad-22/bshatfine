"use client";

import { useEffect } from "react";

// Same breakpoint as the phone footer in globals.css.
const PHONE_QUERY = "(max-width: 599px)";
// Shared <details name>: the browser keeps only one section of this group open.
const GROUP = "footer-sections";

// The footer's <details> sections (Footer.tsx) arrive open from the server.
// Phones: closed once hydrated, and only ONE can be open at a time (opening a
// section closes the others), so the footer stays short. Tablets and wide
// screens: always open; the heading is not a button there (out of the Tab
// order, and a toggle is undone). Crossing the breakpoint (rotating a tablet,
// resizing) applies the other mode. Renders nothing.
export function FooterSections() {
  useEffect(() => {
    const mq = window.matchMedia(PHONE_QUERY);
    const sections = () => document.querySelectorAll<HTMLDetailsElement>("footer details.fsec");

    const apply = () => {
      for (const d of sections()) {
        const summary = d.querySelector("summary");
        if (mq.matches) {
          // Phone: close first, then join the group (one open at a time).
          d.open = false;
          d.setAttribute("name", GROUP);
          summary?.removeAttribute("tabindex");
        } else {
          // Wider: leave the group first, otherwise the browser would
          // allow only one open section, then open them all.
          d.removeAttribute("name");
          d.open = true;
          if (summary) summary.tabIndex = -1;
        }
      }
    };

    // "toggle" does not bubble: listen in the capture phase.
    const onToggle = (e: Event) => {
      const d = e.target;
      if (!(d instanceof HTMLDetailsElement) || !d.matches("footer details.fsec")) return;

      if (!mq.matches) {
        // Wider screens: sections always stay open.
        if (!d.open) d.open = true;
        return;
      }

      // Phone: backup for older browsers without <details name> support -
      // when one section opens, close the others.
      if (d.open) {
        for (const other of sections()) {
          if (other !== d && other.open) other.open = false;
        }
      }
    };

    apply();
    mq.addEventListener("change", apply);
    document.addEventListener("toggle", onToggle, true);
    return () => {
      mq.removeEventListener("change", apply);
      document.removeEventListener("toggle", onToggle, true);
    };
  }, []);

  return null;
}