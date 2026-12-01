"use client";

import { useEffect } from "react";

// The one scroll animation of the site, in two modes:
//  - wide screens (901px and up): anything marked `data-reveal` fades in and
//    rises 16px, once, when its top reaches the viewport (revealOnce below,
//    unchanged);
//  - phones and tablets (900px and below): `data-reveal` and `data-reveal-m`
//    blocks ease into place EVERY time they enter the viewport, from below
//    when scrolling down and from above when scrolling up (revealBothWays).
// The mode follows the window width (rotating a tablet switches it).
//
// How it stays safe (both modes):
//  - The server HTML is always fully visible (works without JavaScript).
//  - The hidden state is a paused Web Animation, not a style or class. It never
//    changes an element's attributes, so it cannot cause a hydration mismatch,
//    even on streamed sections React has not hydrated yet.
//  - Only after mount, and only blocks out of view, get hidden. What is on
//    screen when the page loads (hero, heading, first blocks) is left alone.
//  - Cleanup cancels every pending animation. (React Strict Mode mounts effects
//    twice in development; a leftover paused animation from the first mount is
//    what used to keep blocks invisible.)
//  - prefers-reduced-motion: nothing is ever hidden or animated.
const SELECTOR = "[data-reveal]";
const MOBILE_SELECTOR = "[data-reveal], [data-reveal-m]";
const MOBILE_QUERY = "(max-width: 900px)";

export function Reveal() {
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mobile = window.matchMedia(MOBILE_QUERY);
    let stop: (() => void) | null = null;

    const start = () => {
      stop?.();
      stop = reduce.matches ? null : mobile.matches ? revealBothWays() : revealOnce();
    };
    start();

    // Turning "reduce motion" on shows everything; crossing the breakpoint
    // switches mode (everything is shown first, then set up again).
    reduce.addEventListener("change", start);
    mobile.addEventListener("change", start);
    return () => {
      reduce.removeEventListener("change", start);
      mobile.removeEventListener("change", start);
      stop?.();
    };
  }, []);

  return null;
}

// ---------------------------------------------------------------------------
// Wide screens: once, on the way down (the original behaviour).

// "Near the viewport": a block whose top is less than this far below the
// bottom edge counts as on screen (so blocks just below the fold never hide).
const MARGIN = 40;
const STAGGER_MS = 70;
const KEYFRAMES: Keyframe[] = [
  { opacity: 0, transform: "translateY(16px)" },
  { opacity: 1, transform: "translateY(0)" },
];

// It checks the top edge against the window height on scroll/resize, so tall
// blocks, cards inside the horizontal rail (which an IntersectionObserver would
// see as clipped) and a page restored halfway down all reveal.
function revealOnce(): () => void {
  const pending = new Map<Element, Animation>();
  const settled = new WeakSet<Element>();

  const isNear = (el: Element) => el.getBoundingClientRect().top < window.innerHeight + MARGIN;

  const prepare = (el: Element) => {
    if (settled.has(el) || pending.has(el)) return;
    if (isNear(el)) {
      settled.add(el);
      return;
    }
    const animation = el.animate(KEYFRAMES, {
      duration: 600,
      easing: "ease-out",
      fill: "backwards",
    });
    animation.pause();
    pending.set(el, animation);
  };

  // Reads all positions first, then starts the animations (no layout thrash).
  const check = () => {
    const due: Element[] = [];
    for (const [el, animation] of pending) {
      if (!el.isConnected) {
        animation.cancel();
        pending.delete(el);
      } else if (isNear(el)) {
        due.push(el);
      }
    }
    const perParent = new Map<Element | null, number>();
    for (const el of due) {
      const index = perParent.get(el.parentElement) ?? 0;
      perParent.set(el.parentElement, index + 1);
      const animation = pending.get(el)!;
      animation.effect?.updateTiming({ delay: Math.min(index, 5) * STAGGER_MS });
      animation.play();
      pending.delete(el);
      settled.add(el);
    }
  };

  let frame = 0;
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0;
      check();
    });
  };

  const scan = (root: ParentNode) => root.querySelectorAll(SELECTOR).forEach(prepare);
  scan(document);

  // Content that arrives later (streamed sections, the next page after a
  // navigation) gets the same treatment.
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      record.addedNodes.forEach((node) => {
        if (!(node instanceof Element)) return;
        if (node.matches(SELECTOR)) prepare(node);
        scan(node);
      });
    }
    schedule();
  });
  observer.observe(document.body, { childList: true, subtree: true });

  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);

  return () => {
    observer.disconnect();
    window.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", schedule);
    cancelAnimationFrame(frame);
    for (const animation of pending.values()) animation.cancel();
    pending.clear();
  };
}

// ---------------------------------------------------------------------------
// Phones and tablets: every time, in both directions.

const M_SHIFT = 24;
const M_DURATION = 450;
const M_STAGGER_MS = 60;

// An IntersectionObserver watches each block. Its first report decides the
// start: on screen -> left alone; off screen -> hidden, 24px below or above
// depending on which side it is. When a hidden block comes into view it eases
// into place (450ms, transform and opacity only) from the side the scroll
// brings it from: from below when scrolling down, from above when scrolling
// up. Neighbours entering together (cards in one row) get a small stagger.
// When it leaves, it is hidden again, so it animates the next time too.
//
// Never hidden: a block holding a form field (nothing moves while typing) and
// a block with focus inside. The bottom sheet and the admin have no such
// blocks (and the admin does not load this component).
function revealBothWays(): () => void {
  const animations = new Map<Element, Animation>();
  const known = new WeakSet<Element>();

  // The last scroll direction: 1 down, -1 up, 0 not scrolled yet. A passive
  // listener that only compares two numbers.
  let lastY = window.scrollY;
  let direction: 1 | -1 | 0 = 0;
  const onScroll = () => {
    const y = window.scrollY;
    if (y !== lastY) direction = y > lastY ? 1 : -1;
    lastY = y;
  };
  window.addEventListener("scroll", onScroll, { passive: true });

  const animate = (el: Element, from: 1 | -1, delay = 0) => {
    animations.get(el)?.cancel();
    const animation = el.animate(
      [
        { opacity: 0, transform: `translateY(${from * M_SHIFT}px)` },
        { opacity: 1, transform: "translateY(0)" },
      ],
      { duration: M_DURATION, easing: "ease-out", fill: "backwards", delay },
    );
    animations.set(el, animation);
    return animation;
  };
  const hide = (el: Element, from: 1 | -1) => animate(el, from).pause();

  const io = new IntersectionObserver((entries) => {
    const perParent = new Map<Element | null, number>();
    for (const entry of entries) {
      const el = entry.target;
      const first = !known.has(el);
      known.add(el);
      const rootBounds = entry.rootBounds ?? { top: 0, bottom: window.innerHeight };

      if (entry.isIntersecting) {
        const hidden = animations.get(el);
        if (first || !hidden || hidden.playState !== "paused") continue;
        // The side it enters from: scrolling down -> from below, up -> from
        // above. (Before any scroll: from where it is.) Decided now, not when
        // it was hidden, because a jump (e.g. scrolled to the top by a link)
        // can carry a block past the screen without it ever being in view.
        const fromAbove = direction === 0 ? entry.boundingClientRect.top < rootBounds.top : direction < 0;
        const index = perParent.get(el.parentElement) ?? 0;
        perParent.set(el.parentElement, index + 1);
        const animation = animate(el, fromAbove ? -1 : 1, Math.min(index, 5) * M_STAGGER_MS);
        animation.finished.then(
          () => {
            if (animations.get(el) === animation) {
              animation.cancel();
              animations.delete(el);
            }
          },
          () => {},
        );
        continue;
      }

      // Not laid out yet (streamed HTML arrives in a hidden holder before React
      // moves it into place): no position to judge from. Look again shortly;
      // until then it stays visible.
      const box = entry.boundingClientRect;
      if (first && box.width === 0 && box.height === 0) {
        known.delete(el);
        retry(el);
        continue;
      }

      // Off screen (at load, or just left).
      if (el.contains(document.activeElement)) continue;
      const above = entry.boundingClientRect.bottom <= rootBounds.top;
      hide(el, above ? -1 : 1);
    }
  });

  // A fresh observe() gives a fresh first report. At most 20 tries, 100ms apart.
  const tries = new WeakMap<Element, number>();
  const timers = new Set<number>();
  const retry = (el: Element) => {
    const n = (tries.get(el) ?? 0) + 1;
    tries.set(el, n);
    if (n > 20) return;
    const timer = window.setTimeout(() => {
      timers.delete(timer);
      if (!el.isConnected || !watched.has(el)) return;
      io.unobserve(el);
      io.observe(el);
    }, 100);
    timers.add(timer);
  };

  const watched = new Set<Element>();
  const watch = (el: Element) => {
    if (watched.has(el) || el.querySelector("input, textarea, select")) return;
    watched.add(el);
    io.observe(el);
  };
  const scan = (root: ParentNode) => root.querySelectorAll(MOBILE_SELECTOR).forEach(watch);
  scan(document);

  // Streamed sections and the next page after a navigation.
  const observer = new MutationObserver((records) => {
    let removed = false;
    for (const record of records) {
      record.addedNodes.forEach((node) => {
        if (!(node instanceof Element)) return;
        if (node.matches(MOBILE_SELECTOR)) watch(node);
        scan(node);
      });
      removed ||= record.removedNodes.length > 0;
    }
    // Blocks of the previous page: stop watching them.
    if (removed) {
      for (const el of watched) {
        if (el.isConnected) continue;
        animations.get(el)?.cancel();
        animations.delete(el);
        io.unobserve(el);
        watched.delete(el);
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  return () => {
    window.removeEventListener("scroll", onScroll);
    for (const timer of timers) window.clearTimeout(timer);
    observer.disconnect();
    io.disconnect();
    watched.clear();
    for (const animation of animations.values()) animation.cancel();
    animations.clear();
  };
}
