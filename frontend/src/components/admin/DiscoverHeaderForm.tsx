"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatDate, formatNumber } from "@/lib/numbers";
import {
  AdminApiError,
  DISCOVER_INTRO_MAX,
  DISCOVER_TITLE_MAX,
  getAdminDiscoverPage,
  updateDiscoverPage,
  type AdminDiscoverPageDto,
  type DiscoverPageInput,
} from "@/lib/admin-api";
import { rateProblem, type Problem } from "@/lib/problem";
import { ConflictNotice, inputClass, primaryButton } from "./AdminControls";
import { isRateLimited, ProblemNotice } from "./ProblemNotice";

type Field = keyof DiscoverPageInput;
type Values = Record<Field, string>;

const emptyValues: Values = { titleAr: "", titleEn: "", introAr: "", introEn: "" };

function toValues(dto: AdminDiscoverPageDto): Values {
  return {
    titleAr: dto.titleAr ?? "",
    titleEn: dto.titleEn ?? "",
    introAr: dto.introAr ?? "",
    introEn: dto.introEn ?? "",
  };
}

// The title and introduction at the top of the public Discover page (Admin
// only). Same flow as the contact details form: the version read with the
// texts goes back with the save, and a 409 keeps what was typed until the
// person chooses to load the latest version.
export function DiscoverHeaderForm() {
  const t = useTranslations("Admin.discover");
  const tf = useTranslations("Admin.form");
  const locale = useLocale();
  const uid = useId();
  const num = (value: number) => formatNumber(value, locale);

  const [load, setLoad] = useState<"loading" | "ready" | "error">("loading");
  const [dto, setDto] = useState<AdminDiscoverPageDto | null>(null);
  const [values, setValues] = useState<Values>(emptyValues);
  const [baseline, setBaseline] = useState(JSON.stringify(emptyValues));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [rate, setRate] = useState<Problem | null>(null);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const statusRef = useRef<HTMLDivElement | null>(null);
  const [statusFocus, setStatusFocus] = useState(0);
  useEffect(() => {
    if (statusFocus > 0) statusRef.current?.focus();
  }, [statusFocus]);

  const dirty = JSON.stringify(values) !== baseline;
  const dirtyRef = useRef(false);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);
  const waiting = isRateLimited(rate);

  function apply(next: AdminDiscoverPageDto) {
    const v = toValues(next);
    setConflict(false);
    setDto(next);
    setValues(v);
    setBaseline(JSON.stringify(v));
  }

  useEffect(() => {
    let cancelled = false;
    getAdminDiscoverPage().then(
      (next) => {
        if (cancelled) return;
        apply(next);
        setLoad("ready");
      },
      () => !cancelled && setLoad("error"),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  // Warn before leaving with unsaved changes (tab close, reload, in-app links).
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current) e.preventDefault();
    };
    const onClick = (e: MouseEvent) => {
      if (!dirtyRef.current || e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      if (a.origin !== location.origin) return;
      if (a.pathname === location.pathname && a.search === location.search) return;
      if (!window.confirm(tf("leaveConfirm"))) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [tf]);

  function describe(e: unknown): string {
    if (e instanceof AdminApiError) return e.detail ?? tf("apiError", { status: num(e.status) });
    return tf("networkError");
  }

  async function save() {
    if (!dto || busy || waiting) return;
    setBusy(true);
    setError(null);
    setRate(null);
    setSuccess(null);
    try {
      apply(await updateDiscoverPage(values, dto.version));
      setSuccess(t("headerSavedOk"));
      setStatusFocus((n) => n + 1);
    } catch (e) {
      if (e instanceof AdminApiError && e.status === 429) setRate(rateProblem(e.retryAfter));
      else if (e instanceof AdminApiError && e.status === 409) setConflict(true);
      else setError(describe(e));
    } finally {
      setBusy(false);
    }
  }

  async function loadLatest() {
    setReloading(true);
    try {
      apply(await getAdminDiscoverPage());
      setError(null);
      setSuccess(tf("latestLoadedOk"));
      setStatusFocus((n) => n + 1);
    } catch (e) {
      setError(describe(e));
    } finally {
      setReloading(false);
    }
  }

  const heading = (
    <>
      <h2 id={`${uid}-title`} className="text-xl font-bold">
        {t("headerTitle")}
      </h2>
      <p className="mt-2 max-w-prose text-ink/80">{t("headerIntro")}</p>
    </>
  );

  if (load !== "ready") {
    return (
      <section aria-labelledby={`${uid}-title`} className="mt-8 border-t border-line pt-6">
        {heading}
        <p role={load === "error" ? "alert" : "status"} className="mt-4 text-ink/70">
          {load === "error" ? t("headerLoadError") : t("headerLoading")}
        </p>
      </section>
    );
  }

  const field = (name: Field, label: string, multiline: boolean) => {
    const id = `${uid}-${name}`;
    const ar = name.endsWith("Ar");
    const max = multiline ? DISCOVER_INTRO_MAX : DISCOVER_TITLE_MAX;
    const props = {
      id,
      value: values[name],
      readOnly: busy,
      lang: ar ? "ar" : "en",
      dir: ar ? ("rtl" as const) : ("ltr" as const),
      maxLength: max,
      "aria-describedby": `${id}-hint`,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        setValues((v) => ({ ...v, [name]: e.target.value })),
    };
    return (
      <div>
        <label htmlFor={id} className="block font-medium">
          {label}
        </label>
        {multiline ? (
          <textarea {...props} rows={5} className={`${inputClass} leading-relaxed`} />
        ) : (
          <input {...props} type="text" autoComplete="off" className={inputClass} />
        )}
        <p id={`${id}-hint`} className="mt-1 text-sm text-ink/70">
          {t("emptyDefault")} {t("chars", { count: num(values[name].length), max: num(max) })}
        </p>
      </div>
    );
  };

  return (
    <section aria-labelledby={`${uid}-title`} className="mt-8 border-t border-line pt-6">
      {heading}
      <p className="mt-2 text-sm text-ink/70">
        {dto?.updatedAt
          ? t("updated", { date: formatDate(dto.updatedAt, locale, { dateStyle: "medium", timeStyle: "short" }) })
          : t("notSavedYet")}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        noValidate
        className="mt-6"
      >
        <div className="grid gap-6 md:grid-cols-2">
          {field("titleAr", t("titleAr"), false)}
          {field("titleEn", t("titleEn"), false)}
          {field("introAr", t("introAr"), true)}
          {field("introEn", t("introEn"), true)}
        </div>

        <div className="mt-6">
          <div ref={statusRef} tabIndex={-1} aria-live="polite" role="status" className="outline-none empty:hidden">
            {success && <p className="mb-4 font-medium text-pine">{success}</p>}
            {dirty && !success && !error && <p className="mb-4 text-sm text-ink/70">{tf("unsaved")}</p>}
          </div>
          {error && (
            <p role="alert" className="mb-4 border-s-4 border-alert-danger bg-stone px-4 py-3 text-alert-danger">
              <span className="sr-only">{tf("errorTitle")}: </span>
              {error}
            </p>
          )}
          {rate && (
            <div className="mb-4">
              <ProblemNotice problem={rate} onRateDone={() => setRate(null)} />
            </div>
          )}
          <ConflictNotice
            open={conflict}
            title={t("headerConflictTitle")}
            text={t("headerConflictText")}
            loadLatest={tf("loadLatest")}
            loadLatestConfirm={tf("loadLatestConfirm")}
            loadLatestYes={tf("loadLatestYes")}
            loadingLatest={tf("loadingLatest")}
            cancel={tf("cancel")}
            reloading={reloading}
            onLoadLatest={loadLatest}
          />
          <button type="submit" disabled={busy || waiting || conflict} className={primaryButton}>
            {busy ? t("saving") : t("save")}
          </button>
        </div>
      </form>
    </section>
  );
}
