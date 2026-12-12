"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import {
  AdminApiError,
  COUNCIL_TERM_LIMITS,
  deleteCouncilTerm,
  listCouncilTerms,
  publishCouncilTerm,
  startNewCouncilTerm,
  unpublishCouncilTerm,
  type AdminCouncilTermDto,
} from "@/lib/admin-api";
import { isAdmin } from "@/lib/auth-api";
import { formatNumber, formatYear } from "@/lib/numbers";
import { rateProblem, toProblem, type Problem } from "@/lib/problem";
import { dangerButton, inputClass, neutralButton, outlineButton, primaryButton } from "./AdminControls";
import { useAdminUser } from "./AdminGuard";
import { Modal, useModalClose } from "./Modal";
import { isRateLimited, ProblemNotice } from "./ProblemNotice";

const smallButton =
  "inline-flex min-h-11 items-center justify-center rounded-control border px-4 font-medium disabled:cursor-not-allowed disabled:opacity-50";

// The council in office: a council (not a committee) without an end year.
export const isOpenCouncil = (t: Pick<AdminCouncilTermDto, "endYear" | "isCommittee">) =>
  t.endYear === null && !t.isCommittee;

// "1963 – 1998", or "2025 – today", in the digits of the page.
export function termPeriod(t: Pick<AdminCouncilTermDto, "startYear" | "endYear">, locale: string, today: string) {
  return `${formatYear(t.startYear, locale)} – ${t.endYear === null ? today : formatYear(t.endYear, locale)}`;
}

// Municipal history (Admins and Editors): every council term and committee, in
// the public order (by start year, a council before a committee of the same
// year), with publish / unpublish, edit and delete. Admins also get "Start a
// new council term" (the API refuses it to Editors, so they do not see it).
export function CouncilTermsPanel() {
  const t = useTranslations("Admin.history");
  const locale = useLocale();
  const num = (value: number) => formatNumber(value, locale);
  const admin = isAdmin(useAdminUser());
  const [attempt, setAttempt] = useState(0);
  const [terms, setTerms] = useState<AdminCouncilTermDto[] | null>(null);
  const [loadProblem, setLoadProblem] = useState<Problem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<AdminCouncilTermDto | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listCouncilTerms().then(
      (list) => {
        if (cancelled) return;
        setTerms(list);
        setLoadProblem(null);
      },
      (e) => !cancelled && setLoadProblem(toProblem(e)),
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const upsert = (term: AdminCouncilTermDto) =>
    setTerms((list) => list?.map((x) => (x.id === term.id ? term : x)) ?? null);

  async function act(id: string, action: () => Promise<void>) {
    setBusyId(id);
    setProblem(null);
    setNotice(null);
    try {
      await action();
    } catch (e) {
      setProblem(toProblem(e));
    } finally {
      setBusyId(null);
    }
  }

  function toggle(term: AdminCouncilTermDto) {
    return act(term.id, async () => {
      upsert(term.isPublished ? await unpublishCouncilTerm(term.id) : await publishCouncilTerm(term.id));
      setNotice(t(term.isPublished ? "unpublishedOk" : "publishedOk", { name: term.presidentAr }));
    });
  }

  const today = t("today");
  const open = terms?.find(isOpenCouncil) ?? null;

  return (
    <div className="max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold md:text-3xl">{t("title")}</h1>
        <div className="flex flex-wrap gap-3">
          {admin && (
            <button type="button" onClick={() => setStarting(true)} disabled={terms === null} className={outlineButton}>
              {t("startNew")}
            </button>
          )}
          <Link href="/admin/municipal-history/new" className={primaryButton}>
            {t("add")}
          </Link>
        </div>
      </div>
      <p className="mt-2 max-w-prose text-ink/80">{t("intro")}</p>

      <div aria-live="polite" role="status" className="empty:hidden">
        {notice && <p className="mt-6 font-medium text-pine">{notice}</p>}
        {terms === null && !loadProblem && <p className="mt-8 text-ink/70">{t("loading")}</p>}
      </div>
      {problem && (
        <div className="mt-6">
          <ProblemNotice problem={problem} onRateDone={() => setProblem(null)} />
        </div>
      )}
      {loadProblem && (
        <div className="mt-8">
          <ProblemNotice problem={loadProblem} onRateDone={() => setAttempt((n) => n + 1)} />
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="mt-3 min-h-11 font-semibold underline underline-offset-4"
          >
            {t("retry")}
          </button>
        </div>
      )}

      {terms && terms.length === 0 && <p className="mt-8 text-ink/80">{t("empty")}</p>}

      {terms && terms.length > 0 && (
        <ul aria-label={t("listLabel")} className="mt-8 border-t border-line">
          {terms.map((term) => {
            const busy = busyId !== null;
            const waiting = isRateLimited(problem);
            const fromCouncil = isOpenCouncil(term) && term.members.length === 0;
            return (
              <li key={term.id} className={`border-b border-line py-5 ${term.isCommittee ? "ps-6" : ""}`} data-term={term.id}>
                <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-semibold tabular-nums text-clay">{termPeriod(term, locale, today)}</span>
                  {term.isCommittee && (
                    <span className="inline-flex items-center rounded-full border border-dashed border-clay/70 px-2.5 py-0.5 text-xs font-semibold text-clay">
                      {t("committee")}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-2 text-sm font-medium">
                    <span aria-hidden className={`size-2 shrink-0 rounded-full ${term.isPublished ? "bg-pine" : "bg-ink/30"}`} />
                    {term.isPublished ? t("published") : t("unpublished")}
                  </span>
                </p>
                <p lang="ar" dir="rtl" className="mt-1 text-lg font-bold break-words">
                  {term.presidentAr}
                </p>
                <p lang="en" dir="ltr" className="text-start text-sm text-ink/70">
                  {term.presidentEn ?? <span className="text-ink/60">{t("noEnglish")}</span>}
                </p>
                <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink/80">
                  <span>
                    {t("achievementCount", {
                      count: term.achievements.length,
                      n: num(term.achievements.length),
                      max: num(COUNCIL_TERM_LIMITS.achievements),
                    })}
                  </span>
                  <span>
                    {fromCouncil
                      ? t("membersFromCouncil")
                      : t("memberCount", {
                          count: term.members.length,
                          n: num(term.members.length),
                          max: num(COUNCIL_TERM_LIMITS.members),
                        })}
                  </span>
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link
                    href={`/admin/municipal-history/${term.id}`}
                    aria-label={t("editLabel", { name: term.presidentAr, period: termPeriod(term, locale, today) })}
                    className={`${smallButton} border-pine bg-paper text-pine`}
                  >
                    {t("edit")}
                  </Link>
                  <button
                    type="button"
                    disabled={busy || waiting}
                    aria-label={t(term.isPublished ? "unpublishLabel" : "publishLabel", { name: term.presidentAr })}
                    onClick={() => toggle(term)}
                    className={`${smallButton} border-ink/40 bg-paper`}
                  >
                    {busyId === term.id ? t("working") : term.isPublished ? t("unpublish") : t("publish")}
                  </button>
                  <button
                    type="button"
                    disabled={busy || waiting}
                    aria-label={t("deleteLabel", { name: term.presidentAr })}
                    onClick={() => setDeleting(term)}
                    className={`${smallButton} border-alert-danger bg-paper text-alert-danger`}
                  >
                    {t("delete")}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {deleting && (
        <Modal title={t("deleteTitle")} onClose={() => setDeleting(null)}>
          <DeleteBody
            term={deleting}
            onDeleted={() => {
              setTerms((list) => list?.filter((x) => x.id !== deleting.id) ?? null);
              setNotice(t("deletedOk", { name: deleting.presidentAr }));
            }}
          />
        </Modal>
      )}
      {starting && admin && terms && (
        <Modal title={t("startTitle")} onClose={() => setStarting(false)}>
          <StartNewBody
            open={open}
            onStarted={(created) => {
              setNotice(t("startedOk", { name: created.presidentAr, year: formatYear(created.startYear, locale) }));
              // The outgoing term changed too: read the whole list again.
              setAttempt((n) => n + 1);
            }}
          />
        </Modal>
      )}
    </div>
  );
}

function DeleteBody({ term, onDeleted }: { term: AdminCouncilTermDto; onDeleted: () => void }) {
  const t = useTranslations("Admin.history");
  const locale = useLocale();
  const close = useModalClose();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const sending = useRef(false);
  const cancelRef = useRef<HTMLButtonElement>(null);

  // Start on the harmless button (the dialog opens after this effect runs).
  useEffect(() => {
    const timer = setTimeout(() => cancelRef.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, []);

  async function confirm() {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setProblem(null);
    try {
      await deleteCouncilTerm(term.id);
    } catch (e) {
      setProblem(toProblem(e));
      sending.current = false;
      setBusy(false);
      return;
    }
    close();
    onDeleted();
  }

  return (
    <>
      <p className="mt-3">
        {t.rich("deleteQuestion", {
          term: term.presidentAr,
          period: termPeriod(term, locale, t("today")),
          name: (chunks) => (
            <strong lang="ar" dir="rtl" className="break-words">
              {chunks}
            </strong>
          ),
        })}
      </p>
      <p className="mt-3">{t("deleteWarning")}</p>
      <div aria-live="polite" className="empty:hidden">
        {problem && (
          <div className="mt-4">
            <ProblemNotice problem={problem} onRateDone={() => setProblem(null)} />
          </div>
        )}
      </div>
      <div className="mt-5 flex flex-wrap gap-3">
        <button type="button" onClick={confirm} disabled={busy || isRateLimited(problem)} className={dangerButton}>
          {busy ? t("deleting") : t("deleteYes")}
        </button>
        <button ref={cancelRef} type="button" onClick={close} disabled={busy} className={neutralButton}>
          {t("cancel")}
        </button>
      </div>
    </>
  );
}

// Election day (Admins only). Says exactly what will happen to the term in
// office before anything is sent; the API does it all in one transaction.
function StartNewBody({
  open,
  onStarted,
}: {
  open: AdminCouncilTermDto | null;
  onStarted: (created: AdminCouncilTermDto) => void;
}) {
  const t = useTranslations("Admin.history");
  const tf = useTranslations("Admin.form");
  const locale = useLocale();
  const close = useModalClose();
  const uid = useId();
  const nextYear = new Date().getFullYear() + 1;
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [presidentAr, setPresidentAr] = useState("");
  const [presidentEn, setPresidentEn] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rate, setRate] = useState<Problem | null>(null);
  const [invalid, setInvalid] = useState<{ year?: true; presidentAr?: true }>({});
  const yearRef = useRef<HTMLInputElement>(null);
  const presRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => yearRef.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, []);

  const minYear = open?.startYear ?? COUNCIL_TERM_LIMITS.firstYear;
  const yearNumber = /^\d{4}$/.test(year.trim()) ? Number(year.trim()) : null;

  async function submit() {
    if (yearNumber === null || yearNumber < minYear || yearNumber > nextYear) {
      setInvalid({ year: true });
      setError(t("startYearRange", { min: formatYear(minYear, locale), max: formatYear(nextYear, locale) }));
      return yearRef.current?.focus();
    }
    if (!presidentAr.trim()) {
      setInvalid({ presidentAr: true });
      setError(t("presidentArRequired"));
      return presRef.current?.focus();
    }
    setInvalid({});
    setBusy(true);
    setError(null);
    setRate(null);
    try {
      const created = await startNewCouncilTerm({
        startYear: yearNumber,
        presidentAr: presidentAr.trim(),
        presidentEn: presidentEn.trim(),
      });
      close();
      onStarted(created);
    } catch (e) {
      if (e instanceof AdminApiError && e.status === 429) setRate(rateProblem(e.retryAfter));
      else if (e instanceof AdminApiError) setError(e.detail ?? tf("apiError", { status: formatNumber(e.status, locale) }));
      else setError(tf("networkError"));
      setBusy(false);
    }
  }

  const keptMembers = open && open.members.length > 0;

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && !isRateLimited(rate)) void submit();
      }}
      className="mt-3 grid gap-4"
    >
      <div className="grid gap-2 border-s-4 border-gold bg-stone px-4 py-3">
        <p className="font-medium">{t("startExplainTitle")}</p>
        <ol className="list-decimal space-y-1 ps-5">
          {open ? (
            <>
              <li>
                {keptMembers
                  ? t("startStepKeepList", { n: formatNumber(open.members.length, locale) })
                  : t("startStepCopy")}
              </li>
              <li>
                {t.rich("startStepClose", {
                  name: open.presidentAr,
                  start: formatYear(open.startYear, locale),
                  year: yearNumber !== null ? formatYear(yearNumber, locale) : "…",
                  b: (chunks) => (
                    <strong lang="ar" dir="rtl">
                      {chunks}
                    </strong>
                  ),
                })}
              </li>
              <li>{t(open.isPublished ? "startStepOpenPublished" : "startStepOpenHidden")}</li>
            </>
          ) : (
            <li>{t("startStepNoOpen")}</li>
          )}
        </ol>
        <p className="text-sm text-ink/80">{t("startExplainAfter")}</p>
      </div>

      <div className="max-w-48">
        <label htmlFor={`${uid}-year`} className="block font-medium">
          {t("newStartYear")}
        </label>
        <input
          ref={yearRef}
          id={`${uid}-year`}
          type="text"
          inputMode="numeric"
          dir="ltr"
          maxLength={4}
          autoComplete="off"
          readOnly={busy}
          aria-invalid={invalid.year || undefined}
          aria-describedby={`${uid}-year-hint`}
          value={year}
          onChange={(e) => {
            setYear(e.target.value);
            if (invalid.year) setInvalid({});
          }}
          className={inputClass}
        />
        <p id={`${uid}-year-hint`} className="mt-1 text-sm text-ink/70">
          {t("startYearHint", { min: formatYear(minYear, locale), max: formatYear(nextYear, locale) })}
        </p>
      </div>
      <div>
        <label htmlFor={`${uid}-par`} className="block font-medium">
          {t("presidentAr")}
        </label>
        <input
          ref={presRef}
          id={`${uid}-par`}
          type="text"
          lang="ar"
          dir="rtl"
          autoComplete="off"
          maxLength={COUNCIL_TERM_LIMITS.president}
          readOnly={busy}
          aria-required
          aria-invalid={invalid.presidentAr || undefined}
          value={presidentAr}
          onChange={(e) => {
            setPresidentAr(e.target.value);
            if (invalid.presidentAr) setInvalid({});
          }}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor={`${uid}-pen`} className="block font-medium">
          {t("presidentEn")}
        </label>
        <input
          id={`${uid}-pen`}
          type="text"
          lang="en"
          dir="ltr"
          autoComplete="off"
          maxLength={COUNCIL_TERM_LIMITS.president}
          readOnly={busy}
          aria-describedby={`${uid}-pen-hint`}
          value={presidentEn}
          onChange={(e) => setPresidentEn(e.target.value)}
          className={inputClass}
        />
        <p id={`${uid}-pen-hint`} className="mt-1 text-sm text-ink/70">
          {t("englishOptional")}
        </p>
      </div>

      <div aria-live="polite" className="empty:hidden">
        {error && (
          <p role="alert" className="border-s-4 border-alert-danger bg-stone px-4 py-3 text-alert-danger">
            <span className="sr-only">{tf("errorTitle")}: </span>
            <span dir="auto">{error}</span>
          </p>
        )}
      </div>
      {rate && <ProblemNotice problem={rate} onRateDone={() => setRate(null)} />}

      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={busy || isRateLimited(rate)} className={primaryButton}>
          {busy ? t("starting") : t("startYes")}
        </button>
        <button type="button" onClick={close} disabled={busy} className={neutralButton}>
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}
