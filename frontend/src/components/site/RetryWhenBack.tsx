"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// Rendered ONLY where a section was hidden or defaulted because the API could
// not be reached for this render (never when there is genuinely no data).
// The API is often just waking up (cold start): a few seconds later this asks
// the same public endpoints once, through this site's own /api, and when they
// answer, refreshes the server components. That render was never cached (see
// FAILED_READ in src/lib/api.ts), so the server reads the API again and the section
// appears without a page reload. One try only: if the API is still down, the
// page stays as it is.
const RETRY_AFTER_MS = 8000;

type Props = {
  // Same-origin public endpoints, e.g. "/api/council-terms?lang=ar".
  endpoints: string[];
};

export function RetryWhenBack({ endpoints }: Props) {
  const router = useRouter();
  const key = endpoints.join("\n");

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const paths = key.split("\n");
      const answers = await Promise.all(
        paths.map((path) =>
          fetch(path, { cache: "no-store", credentials: "omit" })
            .then((res) => res.ok)
            .catch(() => false),
        ),
      );
      if (!cancelled && answers.some(Boolean)) router.refresh();
    }, RETRY_AFTER_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [key, router]);

  return null;
}
