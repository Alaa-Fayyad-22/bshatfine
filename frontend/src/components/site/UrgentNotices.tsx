import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { directionOf } from "@/components/LanguageNote";
import type { NoticeSummaryDto } from "@/lib/api";
import { formatEventWhen } from "@/lib/event-time";
import { RetryWhenBack } from "./RetryWhenBack";
import { UrgentBar, type UrgentItem } from "./UrgentBar";

// The notices closed earlier in this browser session are hidden before the
// first paint by a script in the root layout's <head> (urgent-prepaint.ts).

// The urgent banner at the top of every public page (see (site)/layout.tsx).
// Renders NOTHING when there is no urgent notice or the API cannot be reached:
// no empty box, and the page never breaks because of it.
//
// It sits above the header, so it must be in the FIRST HTML: streamed in after
// the first paint it would push the whole page down (CLS up to 1.0). Two things
// make sure of that:
//  - getUrgentNotices is cached long enough (expire >= 5 min) to be part of the
//    prerendered page (the static shell), refreshed in the background every
//    minute;
//  - the read starts at the top of the layout (`notices`, a promise), before
//    the rest of the page renders, so it is resolved by the time React sends
//    the first HTML even when a page renders at request time.
// The <Suspense> boundary stays: it depends on the locale (a URL param), and
// Next.js wants such reads inside one so client navigations stay instant.
type Props = { locale: string; notices: Promise<NoticeSummaryDto[] | null> };

export function UrgentNotices(props: Props) {
  return (
    <Suspense fallback={null}>
      <UrgentList {...props} />
    </Suspense>
  );
}

async function UrgentList({ locale, notices: pending }: Props) {
  const notices = await pending;
  // API unreachable (not cached, see getUrgentNotices): try once more shortly.
  if (notices === null) return <RetryWhenBack endpoints={[`/api/notices/urgent?lang=${locale}`]} />;
  if (notices.length === 0) return null;

  const t = await getTranslations("Notices");
  const items: UrgentItem[] = notices.slice(0, 5).map((n) => ({
    id: n.id,
    title: n.title,
    language: n.language,
    dir: directionOf(n.language),
    area: n.area ?? "",
    untilIso: n.validUntil,
    until: n.validUntil
      ? t("validUntil", { date: formatEventWhen(locale, { startsAt: n.validUntil, endsAt: null, isAllDay: false }) })
      : null,
  }));
  const closeLabel = Object.fromEntries(items.map((n) => [n.id, t("closeLabel", { title: n.title })]));

  return (
    <UrgentBar
      items={items}
      label={t("urgentLabel")}
      kicker={t("urgentKicker")}
      closeLabel={closeLabel}
      closeText={t("close")}
      moreText={t("moreUrgent")}
    />
  );
}
