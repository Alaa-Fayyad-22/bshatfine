"use client";

import { useSyncExternalStore } from "react";
import { URGENT_PREPAINT } from "./urgent-prepaint";

const subscribe = () => () => {};

// The urgent banner's pre-paint script (urgent-prepaint.ts), for the root
// layout's <head>. It only matters on a full page load, where it is in the
// server HTML and runs before the first paint. React hydrates that existing
// element (the server snapshot, true, is used while hydrating) and afterwards
// renders nothing. So React never creates a <script> on the client, which it
// would warn about ("Scripts inside React components are never executed") when
// a language switch re-mounts the [locale] root layout.
export function UrgentPrepaint() {
  const fromServer = useSyncExternalStore(subscribe, () => false, () => true);
  return fromServer ? <script dangerouslySetInnerHTML={{ __html: URGENT_PREPAINT }} /> : null;
}
