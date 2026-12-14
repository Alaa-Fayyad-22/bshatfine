import { Suspense, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { getLocale } from "next-intl/server";
import { Photo } from "@/components/site/Photo";
import { SiteForm } from "@/components/site/SiteForm";
import { loginHref } from "@/config/navigation";
import { Link } from "@/i18n/navigation";
import { telHref } from "@/lib/site-meta";
import { RetryWhenBack } from "@/components/site/RetryWhenBack";
import { getSettings } from "@/lib/site-settings";
import { FooterSections } from "./FooterSections";

// The dark footer of the approved design: logo and contact line, two link
// columns, the newsletter form and the legal line.
//
// Each column with a heading is a <details> section (FooterSections):
//  - phones (below 600px): collapsible, closed, the heading a 48px row with a
//    chevron; the logo, address, phone (tel:) and email stay visible;
//  - tablets (600-899px): two columns side by side, sections always open;
//  - wide screens: exactly the original layout; the open <details> and its
//    heading render like the original label and links (globals.css).
// The server HTML has every section open, so wide screens never change before
// hydration; phones close them once hydrated (without JavaScript they stay
// open and can still be closed and opened).
export function Footer() {
  const t = useTranslations("Footer");
  const tn = useTranslations("Nav");
  const th = useTranslations("Header");
  const tf = useTranslations("Forms");

  return (
    <footer className="dark">
      <FooterSections />
      <div className="wrap">
        <div className="fcols">
          <div className="fcol fcol-contact" style={{ flex: "1 1 280px", maxWidth: 360 }}>
            <Photo
              name="logoWhite"
              alt={th("logoAlt")}
              sizes="208px"
              style={{ height: 88, width: "auto", alignSelf: "flex-start" }}
            />
            {/* Contact details come from the API (live), so they stream in. */}
            <Suspense fallback={<Details hall={t("hall")} />}>
              <SavedDetails hall={t("hall")} />
            </Suspense>
          </div>
          <div className="fcol fcol-village" style={{ flex: "1 1 150px" }}>
            <Section heading={t("village")}>
              <Link href="/discover">{tn("discover")}</Link>
              <Link href="/events">{tn("events")}</Link>
              <Link href="/news">{tn("news")}</Link>
            </Section>
          </div>
          <div className="fcol fcol-muni" style={{ flex: "1 1 150px" }}>
            <Section heading={t("municipality")}>
              <Link href="/municipality">{t("council")}</Link>
              <Link href="/services">{t("servicesForms")}</Link>
              <Link href="/report">{t("report")}</Link>
              <Link href="/contact">{tn("contact")}</Link>
            </Section>
          </div>
          <SiteForm
            className="fcol fcol-news"
            style={{ flex: "1 1 280px", maxWidth: 360 }}
            doneStyle={{ borderColor: "var(--gold)", color: "var(--gold)", padding: "12px 14px" }}
            message={tf("comingSoon")}
          >
            <Section heading={t("newsByEmail")}>
              <label htmlFor="nl-email">{t("newsletterText")}</label>
              <div className="nl">
                <input id="nl-email" type="email" placeholder={t("emailPlaceholder")} required />
                <button type="submit">{t("subscribe")}</button>
              </div>
            </Section>
          </SiteForm>
        </div>
        <div className="legal">
          <span>{t("rights")}</span>
          {/* Phase 1 has staff login only, so it stays a discreet footer link. */}
          <span>
            <Link href={loginHref}>{tn("login")}</Link>
          </span>
        </div>
      </div>
    </footer>
  );
}

// A footer column: its heading (the summary) and its content. Open in the
// server HTML; see FooterSections for phones.
function Section({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <details className="fsec" open>
      <summary>
        <span className="label">{heading}</span>
        {/* Points to the reading end when closed, down when open (globals.css). */}
        <svg
          className="fsec-chev"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M9 5l7 7-7 7" />
        </svg>
      </summary>
      <div className="fsec-body">{children}</div>
    </details>
  );
}

async function SavedDetails({ hall }: { hall: string }) {
  const locale = await getLocale();
  const s = await getSettings(locale);
  return (
    <>
      <Details
        hall={hall}
        address={s?.address}
        phone={s?.phone}
        email={s?.email}
        hours={s?.openingHours}
      />
      {/* Read live, so never cached; null only when the API could not be
          reached. One quick retry refreshes the page's contact details
          everywhere (footer, contact page, emergency number). */}
      {s === null && <RetryWhenBack endpoints={[`/api/site-settings?lang=${locale}`]} />}
    </>
  );
}

// Up to three lines: address, phone · email, opening hours. A missing value is
// simply left out (no brackets); without a saved address the first line names
// the Municipal Hall, as in the design.
function Details({
  hall,
  address,
  phone,
  email,
  hours,
}: {
  hall: string;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  hours?: string | null;
}) {
  return (
    <p className="fcontact" style={{ margin: "8px 0 0", lineHeight: 1.8, whiteSpace: "pre-line" }}>
      {address || hall}
      {(phone || email) && (
        <>
          <br />
          {phone && (
            <a href={telHref(phone)} dir="ltr" style={{ unicodeBidi: "isolate" }}>
              {phone}
            </a>
          )}
          {phone && email && " · "}
          {email && (
            <a href={`mailto:${email}`} dir="ltr" style={{ overflowWrap: "anywhere" }}>
              {email}
            </a>
          )}
        </>
      )}
      {hours && (
        <>
          <br />
          {hours}
        </>
      )}
    </p>
  );
}
