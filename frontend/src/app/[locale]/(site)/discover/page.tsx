import type { Metadata } from "next";
import { SiteImage, smallImage } from "@/components/SiteImage";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { directionOf, LanguageNote } from "@/components/LanguageNote";
import { Preparing } from "@/components/Preparing";
import { Hero } from "@/components/site/Hero";
import { photoSrc } from "@/components/site/Photo";
import { PlacesCarousel, type PlaceItem } from "@/components/site/PlacesCarousel";
import { isPlaceCategory } from "@/config/places";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { coverUrl, getDiscoverPage, getEntries, getSprings, type SpringDto } from "@/lib/api";
import { formatYear } from "@/lib/numbers";
import { pageMetadata } from "@/lib/site-meta";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/discover">): Promise<Metadata> {
  return pageMetadata((await params).locale, "discover");
}

// This page blocks on purpose (see Page below): the header texts and the
// places to see are read (cached) before it renders, so they are in the first
// HTML and nothing below them moves when they arrive. Tell the dev-time
// instant-navigation check that this is intended.
export const instant = false;

const GLANCE = ["altitude", "beirut", "district", "residents"] as const;
const STEPS = ["here", "eat", "stay"] as const;

export default async function Page({ params }: PageProps<"/[locale]/discover">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Discover");
  const tn = await getTranslations("Nav");
  // Both cached (part of the prerendered page, so "Places to see" is in the
  // first HTML and nothing moves when it arrives) and never throwing: without
  // the API the hero keeps its default title and the places say they could
  // not be loaded.
  const [header, places] = await Promise.all([getDiscoverPage(locale), getSprings(locale)]);
  const customTitle = header?.title?.trim() || null;
  const intro = header?.intro?.trim() || null;

  return (
    <>
      <Hero
        image={photoSrc("sunset")}
        alt={t("hero.alt")}
        crumbs={[{ label: tn("discover") }]}
        kicker={t("hero.kicker")}
        title={customTitle ?? t("hero.title")}
        titleClassName={customTitle ? titleSize(customTitle) : undefined}
        text={intro ?? undefined}
        className={intro ? "has-intro" : undefined}
      />

      <section className="section" id="story">
        <div className="wrap split" style={{ alignItems: "flex-start" }}>
          <div className="main" style={{ display: "flex", flexDirection: "column", gap: 22 }}>
            <span className="kicker">{t("story.kicker")}</span>
            {/* The published history entries, read live, in their order. */}
            <Suspense fallback={<Loading />}>
              <Story locale={locale} />
            </Suspense>
          </div>
          <div
            className="side panel"
            style={{ display: "flex", flexDirection: "column", gap: 18 }}
            data-reveal
          >
            <span className="label ph">{t("glance.label")}</span>
            {GLANCE.map((key, i) => (
              <div
                key={key}
                className="row"
                style={{
                  padding: "14px 0",
                  gap: 16,
                  justifyContent: "space-between",
                  ...(i === GLANCE.length - 1 && { borderBottom: "1px solid #CFC7B9" }),
                }}
              >
                <span>{t(`glance.${key}`)}</span>
                <span className="ph">{t(`glance.${key}Value`)}</span>
              </div>
            ))}
            <Link className="tlink" href="/contact">
              {t("glance.link")}
            </Link>
          </div>
        </div>
      </section>

      <section className="section band" id="places" aria-labelledby="places-kicker places-title">
        <div className="wrap">
          <div className="head-row" data-reveal>
            <div>
              <span className="kicker" id="places-kicker">
                {t("places.kicker")}
              </span>
              <h2 className="title" id="places-title">
                {t("places.title")}
              </h2>
            </div>
          </div>
          <Places places={places} />
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="head-row" data-reveal>
            <div>
              <span className="kicker">{t("before.kicker")}</span>
              <h2 className="title">{t("before.title")}</h2>
            </div>
          </div>
          <div className="steps">
            {STEPS.map((step) => (
              <div key={step} className="step" data-reveal>
                <span className="num">{t(`before.steps.${step}.num`)}</span>
                <span className="t">{t(`before.steps.${step}.title`)}</span>
                <p className="lead">{t(`before.steps.${step}.text`)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

// The hero title shrinks in two steps for long titles (same steps as the
// news, entry and event pages), so it never overflows.
function titleSize(title: string): string | undefined {
  const length = Array.from(title).length;
  if (length > 80) return "xlong";
  if (length > 28) return "long";
  return undefined;
}

async function Loading() {
  const t = await getTranslations("Entries");
  return (
    <p role="status" className="lead">
      {t("loading")}
    </p>
  );
}

async function LoadError() {
  const t = await getTranslations("Entries");
  return (
    <p role="status" className="lead">
      {t("error")}
    </p>
  );
}

// null when the API cannot be reached (the section then says so).
async function loadHistory(locale: string) {
  try {
    return await getEntries("history", locale);
  } catch {
    return null;
  }
}

// The village story: the published history entries in their order (year,
// title, summary, cover if any), each leading to its own page.
async function Story({ locale }: { locale: string }) {
  const entries = await loadHistory(locale);
  if (entries === null) return <LoadError />;
  if (entries.length === 0) return <Preparing />;

  return (
    <div className="rows">
      {entries.map((e) => {
        const cover = coverUrl(e.coverImageUrl);
        return (
          <Link key={e.id} className="row" href={`/entries/${e.id}`} data-reveal>
            {cover && (
              // Decorative: the title right next to it says what it shows.
              <SiteImage
                src={smallImage(cover)}
                alt=""
                width={240}
                height={180}
                sizes="120px"
                style={{ width: 120, height: 90, objectFit: "cover", flexShrink: 0 }}
              />
            )}
            <div className="ev" style={{ minWidth: 0, overflowWrap: "break-word" }}>
              {e.year !== null && <span className="label">{formatYear(e.year, locale)}</span>}
              <span className="t" lang={e.language} dir={directionOf(e.language)}>
                {e.title}
              </span>
              <span className="m" lang={e.language} dir={directionOf(e.language)}>
                {e.summary}
              </span>
              <LanguageNote language={e.language} locale={locale} of="Entries" />
            </div>
          </Link>
        );
      })}
    </div>
  );
}

// The published places to see (the springs API holds them all), in their
// order, as PlacesCarousel items: only usable photo paths, and an unknown
// category shown as a spring (what the API stores when none is given).
function toItem(p: SpringDto): PlaceItem {
  return {
    id: p.id,
    category: isPlaceCategory(p.category) ? p.category : "spring",
    name: p.name,
    description: p.description,
    photos: p.photos.map((ph) => coverUrl(ph.url)).filter((url): url is string => url !== null),
  };
}

// Places to see: the carousel, or a note when there is nothing (yet) or the
// API could not be reached.
async function Places({ places }: { places: SpringDto[] | null }) {
  if (places === null) return <LoadError />;
  if (places.length === 0) return <Preparing />;
  return <PlacesCarousel items={places.map(toItem)} />;
}
