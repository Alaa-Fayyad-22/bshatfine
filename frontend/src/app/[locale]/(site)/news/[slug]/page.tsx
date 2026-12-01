import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { directionOf, LanguageNote } from "@/components/LanguageNote";
import { DEFAULT_COVER } from "@/components/NewsCover";
import { Hero } from "@/components/site/Hero";
import { NewsGallery } from "@/components/site/NewsGallery";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { coverUrl, getNewsBySlug, type NewsDto } from "@/lib/api";
import { formatDate } from "@/lib/numbers";
import { siteUrl } from "@/lib/site-url";

// Cache Components needs at least one param to prerender the route shell. This
// placeholder only produces the shell; real slugs render on demand.
const SHELL_SLUG = "_";

export function generateStaticParams() {
  return [{ slug: SHELL_SLUG }];
}

// This page blocks on purpose (see Page below): an unknown slug must answer with
// a real 404, which is only possible before any <Suspense> fallback streams.
// Tell the dev-time instant-navigation check that this is intended.
export const instant = false;

// One request per render, shared by generateMetadata and the page.
const loadArticle = cache(
  async (locale: string, slug: string): Promise<NewsDto | null | undefined> => {
    // Building the shell must never depend on the API being up (and the
    // placeholder is not an article anyway).
    if (slug === SHELL_SLUG) return null;
    try {
      return await getNewsBySlug(locale, slug);
    } catch {
      return undefined; // API down
    }
  },
);

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/news/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Meta" });
  const article = await loadArticle(locale, slug);
  if (article) {
    const title = t("pages.article", { title: article.title });
    const path = coverUrl(article.coverImageUrl);
    // Shared links need the photo's absolute address, so only when the site's
    // public address is known (SITE_URL, or Vercel). Otherwise the site-wide
    // defaults apply.
    const base = siteUrl();
    const cover = path && base ? new URL(path, base).toString() : null;
    return {
      title,
      ...(cover && {
        openGraph: { title, type: "article", images: [{ url: cover, alt: article.title }] },
        twitter: { card: "summary_large_image", title, images: [cover] },
      }),
    };
  }
  return { title: t("pages.news") };
}

// The hero title shrinks in two steps for long headlines, so it never overflows.
function titleSize(title: string): string | undefined {
  const length = Array.from(title).length;
  if (length > 80) return "xlong";
  if (length > 28) return "long";
  return undefined;
}

// The article is fetched here, before any <Suspense> boundary (and with no
// loading.tsx, which would be one), so an unknown slug can still produce a
// real HTTP 404. Once a fallback has streamed, the status is stuck at 200.
// getNewsBySlug is cached, which is what lets the route resolve it up front.
export default async function Page({ params }: PageProps<"/[locale]/news/[slug]">) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("News");
  const tn = await getTranslations("Nav");
  const article = await loadArticle(locale, slug);
  if (article === null) notFound();

  const crumbs = [{ label: tn("news"), href: "/news" }];
  const back = (
    <Link className="tlink" href="/news" style={{ alignSelf: "flex-start" }} data-reveal-m>
      {t("back")}
    </Link>
  );
  const column = { maxWidth: 760, display: "flex", flexDirection: "column", gap: 22 } as const;

  // API down: the News hero and a message, never a broken page.
  if (article === undefined) {
    return (
      <>
        <Hero
          image={DEFAULT_COVER}
          alt={t("hero.alt")}
          crumbs={crumbs}
          kicker={t("hero.kicker")}
          title={t("hero.title")}
        />
        <section className="section">
          <div className="wrap">
            <div style={column}>
              <p role="status" className="lead">
                {t("articleError")}
              </p>
              {back}
            </div>
          </div>
        </section>
      </>
    );
  }

  const cover = coverUrl(article.coverImageUrl);
  // The photos, in order, shown in the slider at the top of the article. An
  // article whose cover predates the gallery (or an older API) has no photos
  // list: its cover is then the only photo. The hero band keeps the default
  // News picture, so no photo appears twice.
  const photos = (article.photos ?? [])
    .map((p) => coverUrl(p.url))
    .filter((url): url is string => url !== null);
  if (photos.length === 0 && cover) photos.push(cover);
  const paragraphs = article.body.split(/\n{2,}/).filter((p) => p.trim() !== "");

  return (
    <>
      <Hero
        image={DEFAULT_COVER}
        alt={t("defaultCoverAlt")}
        crumbs={crumbs}
        kicker={
          <time dateTime={article.publishedAt}>
            {formatDate(article.publishedAt, locale, { dateStyle: "long" })}
          </time>
        }
        title={article.title}
        titleClassName={titleSize(article.title)}
        titleLang={article.language}
        titleDir={directionOf(article.language)}
      />

      <section className="section">
        <div className="wrap">
          <article style={column}>
            {photos.length > 0 && <NewsGallery photos={photos} title={article.title} />}
            <LanguageNote language={article.language} locale={locale} />
            <div
              lang={article.language}
              dir={directionOf(article.language)}
              style={{ display: "flex", flexDirection: "column", gap: 22 }}
            >
              {paragraphs.map((p, i) => (
                // data-reveal-m: eases in on phones and tablets only (see Reveal).
                <p key={i} className="lead" style={{ whiteSpace: "pre-line" }} data-reveal-m>
                  {p.trim()}
                </p>
              ))}
            </div>
            {back}
          </article>
        </div>
      </section>
    </>
  );
}
