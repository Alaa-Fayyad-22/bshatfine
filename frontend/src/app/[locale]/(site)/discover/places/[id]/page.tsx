import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { RetryWhenBack } from "@/components/site/RetryWhenBack";
import { Hero } from "@/components/site/Hero";
import { NewsGallery } from "@/components/site/NewsGallery";
import { photoSrc } from "@/components/site/Photo";
import { isPlaceCategory } from "@/config/places";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { coverUrl, getSpring, getSprings, type SpringDto } from "@/lib/api";
import { siteUrl } from "@/lib/site-url";

// One place to see on its own page, linked from the Discover page's carousel.
// Built like the entry page: Cache Components needs one param to prerender the
// route shell, and this placeholder only produces that shell.
const SHELL_ID = "_";

export function generateStaticParams() {
  return [{ id: SHELL_ID }];
}

// Blocks on purpose: an unknown or unpublished id must answer with a real 404
// (the proxy checks it live first, see src/proxy.ts).
export const instant = false;

// One request per render, shared by generateMetadata and the page.
// undefined = the API could not be reached.
const loadPlace = cache(async (locale: string, id: string): Promise<SpringDto | null | undefined> => {
  if (id === SHELL_ID) return null;
  try {
    return await getSpring(locale, id);
  } catch {
    return undefined;
  }
});

// The usable photo paths, full quality, in display order.
const photosOf = (place: SpringDto) =>
  place.photos.map((p) => coverUrl(p.url)).filter((url): url is string => url !== null);

// The start of a text on one line, cut at a whole word.
const EXCERPT = 155;
function excerpt(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  const chars = Array.from(line);
  if (chars.length <= EXCERPT) return line;
  const cut = chars.slice(0, EXCERPT).join("");
  const space = cut.lastIndexOf(" ");
  return `${(space > 0 ? cut.slice(0, space) : cut).replace(/[\s.,;:،؛]+$/, "")}…`;
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/discover/places/[id]">): Promise<Metadata> {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Meta" });
  const place = await loadPlace(locale, id);
  if (!place) return { title: t("pages.discover") };
  const title = t("pages.place", { title: place.name });
  const description = excerpt(place.description);
  // Shared links need the photo's absolute address, so only when the site's
  // public address is known (SITE_URL, or Vercel).
  const path = photosOf(place)[0];
  const base = siteUrl();
  const image = path && base ? new URL(path, base).toString() : null;
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      ...(image && { images: [{ url: image, alt: place.name }] }),
    },
    ...(image && { twitter: { card: "summary_large_image", title, description, images: [image] } }),
  };
}

// The hero title shrinks in two steps for long names, so it never overflows.
function titleSize(title: string): string | undefined {
  const length = Array.from(title).length;
  if (length > 80) return "xlong";
  if (length > 28) return "long";
  return undefined;
}

export default async function Page({ params }: PageProps<"/[locale]/discover/places/[id]">) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Discover");
  const tn = await getTranslations("Nav");
  const place = await loadPlace(locale, id);
  if (place === null) notFound();

  const crumbs = [
    { label: tn("discover"), href: "/discover" },
    { label: t("places.listLabel"), href: "/discover#places" },
  ];
  const back = (
    <Link className="tlink" href="/discover#places" style={{ alignSelf: "flex-start" }}>
      {t("place.back")}
    </Link>
  );

  // API down: a calm message under the Discover hero, never a broken page.
  if (place === undefined) {
    const te = await getTranslations("Entries");
    return (
      <>
        <Hero image={photoSrc("sunset")} alt={t("hero.alt")} crumbs={crumbs} title={te("errorTitle")} />
        <section className="section">
          <div className="wrap">
            <div className="place-body">
              <p role="status" className="lead">
                {te("error")}
              </p>
              {back}
            </div>
          </div>
        </section>
      </>
    );
  }

  const photos = photosOf(place);
  const category = isPlaceCategory(place.category) ? place.category : "spring";
  // The neighbours in the order of the carousel's "All" tab (the API's order).
  // null = the API could not be reached: no neighbours for now, and the
  // browser tries once more shortly (this render is not cached).
  const allPlaces = await getSprings(locale);
  const places = allPlaces ?? [];
  const index = places.findIndex((p) => p.id === place.id);
  const previous = index > 0 ? places[index - 1] : undefined;
  const next = index >= 0 ? places[index + 1] : undefined;

  return (
    <>
      {/* dir="auto": the English page shows the Arabic texts of a place that
          has no English ones. */}
      <Hero
        image={photoSrc("sunset")}
        alt={t("hero.alt")}
        crumbs={[...crumbs, { label: place.name }]}
        kicker={t(`places.categories.${category}`)}
        title={place.name}
        titleClassName={titleSize(place.name)}
        titleDir="auto"
      />
      {allPlaces === null && <RetryWhenBack endpoints={[`/api/springs?lang=${locale}`]} />}

      <section className="section">
        <article className="wrap">
          {photos.length > 0 && (
            <div className="place-gallery">
              <NewsGallery
                // A fresh gallery for each place (next/previous links).
                key={place.id}
                photos={photos}
                title={place.name}
                label={t("places.photosLabel", { name: place.name })}
                sizes="(min-width: 1160px) 1080px, 100vw"
                loading="first-eager"
                highPriority
              />
            </div>
          )}
          <div className="place-body">
            <p className="lead place-text" dir="auto">
              {place.description}
            </p>
            {(previous || next) && (
              <nav className="place-nav" aria-label={t("place.navLabel")}>
                {previous && (
                  <Link className="prev" href={`/discover/places/${previous.id}`} rel="prev">
                    <span className="label">{t("place.previous")}</span>
                    <span className="t" dir="auto">
                      {previous.name}
                    </span>
                  </Link>
                )}
                {next && (
                  <Link className="next" href={`/discover/places/${next.id}`} rel="next">
                    <span className="label">{t("place.next")}</span>
                    <span className="t" dir="auto">
                      {next.name}
                    </span>
                  </Link>
                )}
              </nav>
            )}
            {back}
          </div>
        </article>
      </section>
    </>
  );
}
