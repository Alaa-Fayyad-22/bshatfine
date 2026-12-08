import type { Metadata } from "next";
import { SiteImage, smallImage } from "@/components/SiteImage";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { directionOf, LanguageNote } from "@/components/LanguageNote";
import { Preparing } from "@/components/Preparing";
import { Filters } from "@/components/site/Filters";
import { Hero } from "@/components/site/Hero";
import { NewsGallery } from "@/components/site/NewsGallery";
import { CARD_SIZES, Photo, photoSrc } from "@/components/site/Photo";
import { ENTRY_RULES, knownCategory, PLACE_PHOTO } from "@/config/entries";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import {
  coverUrl,
  getDiscoverPage,
  getEntries,
  getSprings,
  type EntrySummaryDto,
  type SpringDto,
} from "@/lib/api";
import { formatYear } from "@/lib/numbers";
import { pageMetadata } from "@/lib/site-meta";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/discover">): Promise<Metadata> {
  return pageMetadata((await params).locale, "discover");
}

const GLANCE = ["altitude", "beirut", "district", "residents"] as const;
const STEPS = ["here", "eat", "stay"] as const;

export default async function Page({ params }: PageProps<"/[locale]/discover">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Discover");
  const tn = await getTranslations("Nav");
  // Both cached (part of the prerendered page) and never throwing: without the
  // API the hero keeps its default title and the springs section is left out.
  const [header, springs] = await Promise.all([getDiscoverPage(locale), getSprings(locale)]);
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

      {springs && springs.length > 0 && <Springs springs={springs} />}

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

      <section className="section band" id="places">
        <div className="wrap">
          {/* The published places, read live. The filter buttons come with the
              list (there is nothing to filter while it is empty). */}
          <Suspense
            fallback={
              <>
                <PlacesHead />
                <Loading />
              </>
            }
          >
            <Places locale={locale} />
          </Suspense>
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

// The published springs, one row each: text on one side, photos on the other,
// swapping sides from row to row (the grid follows the reading direction, so
// this is right in Arabic and English). On phones: photos on top, no swapping
// (globals.css, .springs). The text may be Arabic on the English page (no
// English entered), hence dir="auto".
async function Springs({ springs }: { springs: SpringDto[] }) {
  const t = await getTranslations("Discover.springs");
  return (
    <section className="section springs" id="springs" aria-labelledby="springs-title">
      <div className="wrap">
        <div className="head-row" data-reveal>
          <h2 className="title" id="springs-title">
            {t("title")}
          </h2>
        </div>
        <div className="spring-rows">
          {springs.map((s, i) => {
            const photos = s.photos
              .map((p) => coverUrl(p.url))
              .filter((url): url is string => url !== null);
            const classes = ["spring-row", i % 2 === 1 && "flip", photos.length === 0 && "no-photos"];
            return (
              <article
                key={s.id}
                className={classes.filter(Boolean).join(" ")}
                aria-labelledby={`spring-${s.id}`}
                data-reveal
              >
                <div className="spring-text">
                  <h3 className="spring-name" id={`spring-${s.id}`} dir="auto">
                    {s.name}
                  </h3>
                  <p className="lead spring-description" dir="auto">
                    {s.description}
                  </p>
                </div>
                {photos.length > 0 && (
                  <div className="spring-photos">
                    <NewsGallery
                      photos={photos}
                      title={s.name}
                      label={t("photosLabel", { name: s.name })}
                      sizes="(min-width: 901px) 600px, 100vw"
                      // Only the page's first spring photo loads at once.
                      loading={i === 0 ? "first-eager" : "lazy"}
                    />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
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
async function load(kind: "history" | "place", locale: string) {
  try {
    return await getEntries(kind, locale);
  } catch {
    return null;
  }
}

// The village story: the published history entries in their order (year,
// title, summary, cover if any), each leading to its own page.
async function Story({ locale }: { locale: string }) {
  const entries = await load("history", locale);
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

async function PlacesHead({ entries }: { entries?: EntrySummaryDto[] }) {
  const t = await getTranslations("Discover");
  return (
    <div className="head-row" data-reveal>
      <div>
        <span className="kicker">{t("places.kicker")}</span>
        <h2 className="title">{t("places.title")}</h2>
      </div>
      {entries && entries.length > 0 && (
        <Filters
          group="places"
          label={t("places.filtersLabel")}
          style={{ margin: 0 }}
          options={(["all", ...ENTRY_RULES.place.categories] as const).map((key) => ({
            key,
            label: t(`places.filters.${key}`),
          }))}
        />
      )}
    </div>
  );
}

// Places to see: the published places in their order, filtered by category.
async function Places({ locale }: { locale: string }) {
  const t = await getTranslations("Entries");
  const entries = await load("place", locale);
  if (entries === null) {
    return (
      <>
        <PlacesHead />
        <LoadError />
      </>
    );
  }
  if (entries.length === 0) {
    return (
      <>
        <PlacesHead />
        <Preparing />
      </>
    );
  }

  return (
    <>
      <PlacesHead entries={entries} />
      <div className="grid g3" data-filter-items="places">
        {entries.map((e) => {
          const category = knownCategory("place", e.category);
          const cover = coverUrl(e.coverImageUrl);
          return (
            <Link
              key={e.id}
              className="pcard"
              href={`/entries/${e.id}`}
              data-cat={category ?? undefined}
              data-reveal
            >
              {cover ? (
                <SiteImage
                  src={smallImage(cover)}
                  alt={e.title}
                  width={840}
                  height={1260}
                  sizes={CARD_SIZES}
                  style={{ height: 420 }}
                />
              ) : (
                // No cover: one of the village photos, decorative.
                <Photo
                  name={category ? PLACE_PHOTO[category] : ENTRY_RULES.place.photo}
                  alt=""
                  sizes={CARD_SIZES}
                  style={{ height: 420 }}
                />
              )}
              {category && <span className="label">{t(`categories.place.${category}`)}</span>}
              <span className="t" lang={e.language} dir={directionOf(e.language)}>
                {e.title}
              </span>
              <span className="d" lang={e.language} dir={directionOf(e.language)}>
                {e.summary}
              </span>
              <LanguageNote language={e.language} locale={locale} of="Entries" />
            </Link>
          );
        })}
      </div>
    </>
  );
}
