import type { Metadata } from "next";
import { SiteImage, smallImage } from "@/components/SiteImage";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { directionOf, LanguageNote } from "@/components/LanguageNote";
import { Preparing } from "@/components/Preparing";
import { Hero } from "@/components/site/Hero";
import { photoSrc } from "@/components/site/Photo";
import { PlacesCarousel, type PlaceItem } from "@/components/site/PlacesCarousel";
import { RetryWhenBack } from "@/components/site/RetryWhenBack";
import { isPlaceCategory } from "@/config/places";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { coverUrl, getDiscoverPage, getHistory, getSprings, type EntrySummaryDto, type SpringDto } from "@/lib/api";
import { formatNumber, formatYear } from "@/lib/numbers";
import { pageMetadata } from "@/lib/site-meta";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/discover">): Promise<Metadata> {
  return pageMetadata((await params).locale, "discover");
}

// This page blocks on purpose (see Page below): the header texts, the
// history entries and the places to see are read (cached) before it renders, so they are in the first
// HTML and nothing below them moves when they arrive. Tell the dev-time
// instant-navigation check that this is intended.
export const instant = false;

type GlanceKey = "altitude" | "beirut" | "district" | "residents";
const STEPS = ["here", "eat", "stay"] as const;

export default async function Page({ params }: PageProps<"/[locale]/discover">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Discover");
  const tn = await getTranslations("Nav");
  // All cached (part of the prerendered page, so "Places to see" is in the
  // first HTML and nothing moves when it arrives) and never throwing: without
  // the API the hero keeps its default title and the places say they could
  // not be loaded. Such a render is never cached (see FAILED_READ in
  // src/lib/api.ts), and the browser tries the failed reads once more.
  const [header, history, places] = await Promise.all([
    getDiscoverPage(locale),
    getHistory(locale),
    getSprings(locale),
  ]);
  const failed = [
    header === null && `/api/discover-page?lang=${locale}`,
    history === null && `/api/entries?kind=history&lang=${locale}`,
    places === null && `/api/springs?lang=${locale}`,
  ].filter((path): path is string => typeof path === "string");
  const customTitle = header?.title?.trim() || null;
  const intro = header?.intro?.trim() || null;
  const storyQuote = header?.storyQuote?.trim() || null;
  const storyText = header?.storyText?.trim() || null;

  // At a glance: each figure in the page's digits with its unit, a dash when
  // not set. The district is always the same (translated).
  const figure = (value: number | null | undefined, unit?: "meters" | "km") => {
    if (value === null || value === undefined) return "—";
    const n = formatNumber(value, locale);
    return unit ? t(`glance.${unit}`, { value: n }) : n;
  };
  const glance: [GlanceKey, string][] = [
    ["altitude", figure(header?.altitudeMeters, "meters")],
    ["beirut", figure(header?.distanceFromBeirutKm, "km")],
    ["district", t("glance.districtValue")],
    ["residents", figure(header?.residents)],
  ];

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

      {/* The village story (design C): the opening line as a large quote and
          the story text, then any published history entries; beside it (under
          it on phones) the figures "at a glance". Without a story the default
          introduction stands in, so the section never looks unfinished. */}
      <section className="section" id="story" aria-labelledby="story-kicker story-title">
        <div className="wrap">
          <div className="head-row" data-reveal>
            <div>
              <span className="kicker" id="story-kicker">
                {t("story.kicker")}
              </span>
              <h2 className="title" id="story-title">
                {t("story.title")}
              </h2>
            </div>
          </div>
          <div className="split story" style={{ alignItems: "flex-start" }}>
            <div className="main story-main">
              <div className="story-body" data-reveal>
                {storyQuote || storyText ? (
                  <>
                    {storyQuote && <p className="story-quote">{storyQuote}</p>}
                    {storyText && <p className="lead story-text">{storyText}</p>}
                  </>
                ) : (
                  <p className="story-quote">{t("story.defaultText")}</p>
                )}
              </div>
              {/* The published history entries, in their order. */}
              <Story entries={history} locale={locale} />
            </div>
            <div className="side panel story-glance" data-reveal>
              <h3 className="label" id="glance-label">
                {t("glance.label")}
              </h3>
              <dl aria-labelledby="glance-label">
                {glance.map(([key, value]) => (
                  <div key={key}>
                    <dt>{t(`glance.${key}`)}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <Link className="tlink" href="/contact">
                {t("glance.link")}
              </Link>
            </div>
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

      {failed.length > 0 && <RetryWhenBack endpoints={failed} />}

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

async function LoadError() {
  const t = await getTranslations("Entries");
  return (
    <p role="status" className="lead">
      {t("error")}
    </p>
  );
}

// Under the story text: the published history entries in their order (year,
// title, summary, cover if any), each leading to its own page. Nothing at all
// when there are none or the API cannot be reached: the story above already
// fills the section.
function Story({ entries, locale }: { entries: EntrySummaryDto[] | null; locale: string }) {
  if (!entries || entries.length === 0) return null;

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
// order, as PlacesCarousel items: the first usable photo path, and an unknown
// category shown as a spring (what the API stores when none is given).
function toItem(p: SpringDto): PlaceItem {
  return {
    id: p.id,
    category: isPlaceCategory(p.category) ? p.category : "spring",
    name: p.name,
    photo: p.photos.map((ph) => coverUrl(ph.url)).find((url) => url !== null) ?? null,
  };
}

// Places to see: the carousel, or a note when there is nothing (yet) or the
// API could not be reached.
async function Places({ places }: { places: SpringDto[] | null }) {
  if (places === null) return <LoadError />;
  if (places.length === 0) return <Preparing />;
  return <PlacesCarousel items={places.map(toItem)} />;
}
