"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import {
  AdminApiError,
  COUNCIL_TERM_LIMITS as L,
  createCouncilTerm,
  getCouncilTerm,
  listCouncil,
  updateCouncilTerm,
  type AdminCouncilTermDto,
  type CouncilTermInput,
} from "@/lib/admin-api";
import { isAdmin } from "@/lib/auth-api";
import { formatNumber, formatYear } from "@/lib/numbers";
import { rateProblem, type Problem } from "@/lib/problem";
import {
  ConfirmPanel,
  ConflictNotice,
  focusLater,
  inputClass,
  neutralButton,
  outlineButton,
  primaryButton,
} from "./AdminControls";
import { useAdminUser } from "./AdminGuard";
import { isOpenCouncil, termPeriod } from "./CouncilTermsPanel";
import { isRateLimited, ProblemNotice } from "./ProblemNotice";

type Fields = {
  startYear: string;
  endYear: string;
  isCommittee: boolean;
  presidentAr: string;
  presidentEn: string;
  noteAr: string;
  noteEn: string;
};
// `key` only identifies a row on screen (rows move): never sent, never compared.
type Achievement = { key: number; textAr: string; textEn: string };
type Member = { key: number; nameAr: string; nameEn: string; roleAr: string; roleEn: string };
type Busy = "save" | "copy" | null;

const emptyFields: Fields = {
  startYear: "",
  endYear: "",
  isCommittee: false,
  presidentAr: "",
  presidentEn: "",
  noteAr: "",
  noteEn: "",
};

// The id of a term just created, for its own page to confirm it.
const CREATED_FLASH_KEY = "council-term-created";

let nextKey = 1;
const newKey = () => nextKey++;

const snapshot = (f: Fields, a: Achievement[], m: Member[]) =>
  JSON.stringify({
    f,
    a: a.map(({ textAr, textEn }) => [textAr, textEn]),
    m: m.map(({ nameAr, nameEn, roleAr, roleEn }) => [nameAr, nameEn, roleAr, roleEn]),
  });

const toFields = (t: AdminCouncilTermDto): Fields => ({
  startYear: String(t.startYear),
  endYear: t.endYear === null ? "" : String(t.endYear),
  isCommittee: t.isCommittee,
  presidentAr: t.presidentAr,
  presidentEn: t.presidentEn ?? "",
  noteAr: t.noteAr ?? "",
  noteEn: t.noteEn ?? "",
});
const toAchievements = (t: AdminCouncilTermDto): Achievement[] =>
  t.achievements.map((a) => ({ key: newKey(), textAr: a.textAr, textEn: a.textEn ?? "" }));
const toMembers = (t: AdminCouncilTermDto): Member[] =>
  t.members.map((m) => ({
    key: newKey(),
    nameAr: m.nameAr,
    nameEn: m.nameEn ?? "",
    roleAr: m.roleAr ?? "",
    roleEn: m.roleEn ?? "",
  }));

const yearOf = (value: string) => (/^\d{4}$/.test(value.trim()) ? Number(value.trim()) : null);

// What a field or a row is called in the "invalid" set.
type InvalidKey = "startYear" | "endYear" | "presidentAr" | `a${number}` | `m${number}` | `r${number}`;

// The council members to copy into the term in office: Admins read the admin
// list (active members, in their order); Editors may not, so they read the
// public list (the same active members, in the same order) in both languages.
// The public English falls back to Arabic: an English text equal to the
// Arabic one is treated as "no English".
async function councilForCopy(admin: boolean): Promise<Omit<Member, "key">[]> {
  if (admin) {
    const list = await listCouncil();
    return list
      .filter((m) => m.isActive)
      .sort((x, y) => x.displayOrder - y.displayOrder)
      .map((m) => ({ nameAr: m.nameAr, nameEn: m.nameEn ?? "", roleAr: m.positionAr, roleEn: m.positionEn ?? "" }));
  }
  const read = async (lang: "ar" | "en") => {
    const res = await fetch(`/api/council?lang=${lang}`, { cache: "no-store" });
    if (!res.ok) throw new AdminApiError(res.status, null);
    return (await res.json()) as { id: string; name: string; position: string }[];
  };
  const [ar, en] = await Promise.all([read("ar"), read("en")]);
  const english = new Map(en.map((m) => [m.id, m]));
  return ar.map((m) => {
    const e = english.get(m.id);
    return {
      nameAr: m.name,
      nameEn: e && e.name !== m.name ? e.name : "",
      roleAr: m.position ?? "",
      roleEn: e && e.position !== m.position ? (e.position ?? "") : "",
    };
  });
}

// The editor of one council term or committee. `id` edits an existing term;
// without it, the first save creates it (and the address becomes the term's
// own). The achievements and members are edited here and saved together with
// the rest, as whole lists.
export function CouncilTermForm({ id }: { id?: string }) {
  const t = useTranslations("Admin.history");
  const tf = useTranslations("Admin.form");
  const locale = useLocale();
  const num = (value: number) => formatNumber(value, locale);
  const admin = isAdmin(useAdminUser());
  const router = useRouter();
  const uid = useId();

  const [load, setLoad] = useState<"loading" | "ready" | "error" | "notfound">(id ? "loading" : "ready");
  const [term, setTerm] = useState<AdminCouncilTermDto | null>(null);
  const [fields, setFields] = useState<Fields>(emptyFields);
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [baseline, setBaseline] = useState(() => snapshot(emptyFields, [], []));
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [rate, setRate] = useState<Problem | null>(null);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [invalid, setInvalid] = useState<Set<InvalidKey>>(new Set());
  const [confirmCopy, setConfirmCopy] = useState(false);
  const statusRef = useRef<HTMLDivElement | null>(null);
  const copyBtnRef = useRef<HTMLButtonElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  // Focus to move after a render: a selector inside the form.
  const [focusTarget, setFocusTarget] = useState<{ selector: string; n: number } | null>(null);
  const focusSoon = (selector: string) => setFocusTarget((f) => ({ selector, n: (f?.n ?? 0) + 1 }));
  useEffect(() => {
    if (!focusTarget) return;
    formRef.current?.querySelector<HTMLElement>(focusTarget.selector)?.focus();
  }, [focusTarget]);

  const dirty = snapshot(fields, achievements, members) !== baseline;
  const dirtyRef = useRef(false);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  const waiting = isRateLimited(rate);
  const readOnly = busy !== null;
  const nextYear = new Date().getFullYear() + 1;
  const today = t("today");

  // Adopt a term the API returned: its fields, lists AND its new version.
  function apply(dto: AdminCouncilTermDto) {
    const f = toFields(dto);
    const a = toAchievements(dto);
    const m = toMembers(dto);
    setTerm(dto);
    setConflict(false);
    setFields(f);
    setAchievements(a);
    setMembers(m);
    setBaseline(snapshot(f, a, m));
    setInvalid(new Set());
  }

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    getCouncilTerm(id).then(
      (dto) => {
        if (cancelled) return;
        if (!dto) return setLoad("notfound");
        apply(dto);
        setLoad("ready");
        // Just created on the "new" page: say so here, once.
        try {
          if (sessionStorage.getItem(CREATED_FLASH_KEY) === dto.id) {
            sessionStorage.removeItem(CREATED_FLASH_KEY);
            setSuccess(t("createdOk"));
            setTimeout(() => statusRef.current?.focus(), 0);
          }
        } catch {
          // sessionStorage unavailable: no message.
        }
      },
      () => !cancelled && setLoad("error"),
    );
    return () => {
      cancelled = true;
    };
    // Loads once per id; `apply` only sets state, `t` is only read for the message.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Warn before leaving with unsaved changes (closing the tab, in-app links).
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

  // The server's own message whenever it gave one (business rules are 400s
  // with the reason, e.g. a second council in office), so nothing fails silently.
  function describe(e: unknown): string {
    if (e instanceof AdminApiError) {
      if (e.detail) return e.detail;
      if (e.status === 404) return t("gone");
      return tf("apiError", { status: num(e.status) });
    }
    return tf("networkError");
  }

  function showError(message: string) {
    setSuccess(null);
    setError(message);
    setTimeout(() => statusRef.current?.focus(), 0);
  }

  // The values as the API wants them, or null (with a message and the first
  // wrong field focused) when something must be fixed first. Empty rows are
  // flagged, not dropped, so "achievement 3" means the same here and in the
  // API's messages.
  function collect(): CouncilTermInput | null {
    const bad = new Set<InvalidKey>();
    let message: string | null = null;
    let focus: string | null = null;
    const flag = (key: InvalidKey, msg: string, selector: string) => {
      bad.add(key);
      if (!message) {
        message = msg;
        focus = selector;
      }
    };

    const start = yearOf(fields.startYear);
    const end = fields.endYear.trim() === "" ? null : yearOf(fields.endYear);
    const range = { min: formatYear(L.firstYear, locale), max: formatYear(nextYear, locale) };
    if (start === null || start < L.firstYear || start > nextYear) {
      flag("startYear", t("startYearInvalid", range), `#${CSS.escape(`${uid}-start`)}`);
    }
    if (fields.endYear.trim() !== "" && (end === null || end > nextYear || (start !== null && end < start))) {
      flag("endYear", t("endYearInvalid", range), `#${CSS.escape(`${uid}-end`)}`);
    }
    if (!fields.presidentAr.trim()) flag("presidentAr", t("presidentArRequired"), `#${CSS.escape(`${uid}-par`)}`);
    achievements.forEach((a, i) => {
      if (!a.textAr.trim()) {
        flag(`a${a.key}`, t("achievementArRequired", { n: num(i + 1) }), `[data-field="a${a.key}-ar"]`);
      }
    });
    members.forEach((m, i) => {
      if (!m.nameAr.trim()) flag(`m${m.key}`, t("memberNameRequired", { n: num(i + 1) }), `[data-field="m${m.key}-nameAr"]`);
      if (m.roleAr.length > L.memberRole || m.roleEn.length > L.memberRole) {
        flag(`r${m.key}`, t("memberRoleTooLong", { n: num(i + 1), max: num(L.memberRole) }), `[data-field="m${m.key}-roleAr"]`);
      }
    });

    setInvalid(bad);
    if (message) {
      // Focus goes to the field to fix; the message (role="alert") is announced.
      setSuccess(null);
      setError(message);
      if (focus) focusSoon(focus);
      return null;
    }
    return {
      startYear: start,
      endYear: end,
      isCommittee: fields.isCommittee,
      presidentAr: fields.presidentAr.trim(),
      presidentEn: fields.presidentEn.trim(),
      noteAr: fields.noteAr.trim(),
      noteEn: fields.noteEn.trim(),
      achievements: achievements.map((a) => ({ textAr: a.textAr.trim(), textEn: a.textEn.trim() })),
      members: members.map((m) => ({
        nameAr: m.nameAr.trim(),
        nameEn: m.nameEn.trim(),
        roleAr: m.roleAr.trim(),
        roleEn: m.roleEn.trim(),
      })),
    };
  }

  async function save() {
    const data = collect();
    if (!data) return;
    setBusy("save");
    setError(null);
    setRate(null);
    setSuccess(null);
    try {
      if (term) {
        apply(await updateCouncilTerm(term.id, data, term.version));
        setSuccess(t("savedOk"));
      } else {
        const created = await createCouncilTerm(data);
        // The new term's own page, through the router: the public-page refresh
        // that follows every change (a server action) refreshes the route the
        // router knows, so the address must not be changed behind its back.
        // That page says "created" (see the load effect).
        try {
          sessionStorage.setItem(CREATED_FLASH_KEY, created.id);
        } catch {
          // The message is optional.
        }
        dirtyRef.current = false; // do not warn about the navigation we trigger
        // The router keeps this page (hidden, with its state) for a later
        // visit: start the next "new term" empty, not with this one's values.
        setFields(emptyFields);
        setAchievements([]);
        setMembers([]);
        setBaseline(snapshot(emptyFields, [], []));
        setInvalid(new Set());
        router.replace(`/admin/municipal-history/${created.id}`);
        return;
      }
      setTimeout(() => statusRef.current?.focus(), 0);
    } catch (e) {
      if (e instanceof AdminApiError && e.status === 429) setRate(rateProblem(e.retryAfter));
      // Keep everything the person typed; offer to load the saved version.
      else if (e instanceof AdminApiError && e.status === 409) setConflict(true);
      else showError(describe(e));
    } finally {
      setBusy(null);
    }
  }

  async function loadLatest() {
    if (!term) return;
    setReloading(true);
    try {
      const latest = await getCouncilTerm(term.id);
      if (!latest) {
        setError(t("gone"));
        return;
      }
      apply(latest);
      setError(null);
      setSuccess(tf("latestLoadedOk"));
    } catch (e) {
      setError(describe(e));
    } finally {
      setReloading(false);
    }
  }

  async function copyCouncil() {
    setConfirmCopy(false);
    setBusy("copy");
    setError(null);
    setRate(null);
    setSuccess(null);
    try {
      const copied = (await councilForCopy(admin)).slice(0, L.members);
      const rows = copied.map((m) => ({ key: newKey(), ...m }));
      setMembers(rows);
      const long = rows.filter((m) => m.roleAr.length > L.memberRole || m.roleEn.length > L.memberRole);
      setInvalid(new Set(long.map((m) => `r${m.key}` as InvalidKey)));
      if (rows.length === 0) setSuccess(t("copyNone"));
      else if (long.length > 0) showError(t("copyLongRoles", { max: num(L.memberRole) }));
      else setSuccess(t("copiedOk", { count: rows.length, n: num(rows.length) }));
    } catch (e) {
      if (e instanceof AdminApiError && e.status === 429) setRate(rateProblem(e.retryAfter));
      else showError(describe(e));
    } finally {
      setBusy(null);
    }
  }

  // ---------- list editing ----------
  function moveRow<T extends { key: number }>(
    list: T[],
    set: (l: T[]) => void,
    index: number,
    dir: -1 | 1,
    prefix: "a" | "m",
  ) {
    const target = index + dir;
    if (target < 0 || target >= list.length) return;
    const next = [...list];
    [next[index], next[target]] = [next[target], next[index]];
    set(next);
    const row = list[index];
    // Focus follows the moved row; at an end, the other move button.
    const pressed = dir < 0 ? "up" : "down";
    const other = dir < 0 ? "down" : "up";
    const atEnd = dir < 0 ? target === 0 : target === list.length - 1;
    focusSoon(`[data-move="${prefix}${row.key}:${atEnd ? other : pressed}"]`);
  }

  function removeRow<T extends { key: number }>(list: T[], set: (l: T[]) => void, index: number, prefix: "a" | "m") {
    const next = list.filter((_, i) => i !== index);
    set(next);
    const neighbour = next[index] ?? next[index - 1];
    focusSoon(neighbour ? `[data-remove="${prefix}${neighbour.key}"]` : `[data-add="${prefix}"]`);
  }

  const setField = <K extends keyof Fields>(key: K, value: Fields[K]) => setFields((f) => ({ ...f, [key]: value }));

  const backLink = (
    <Link href="/admin/municipal-history" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
      {t("backToList")}
    </Link>
  );

  if (load === "loading") {
    return (
      <p role="status" className="text-ink/70">
        {t("loadingTerm")}
      </p>
    );
  }
  if (load === "error" || load === "notfound") {
    return (
      <div role="alert" className="max-w-prose">
        <p>{load === "error" ? t("loadError") : t("notFound")}</p>
        <div className="mt-3">{backLink}</div>
      </div>
    );
  }

  const chars = (value: string, max: number) => t("chars", { count: num(value.length), max: num(max) });
  const smallButton =
    "inline-flex min-h-11 items-center justify-center rounded-control border border-ink/40 bg-paper px-3 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50";
  const openCouncil = term !== null && isOpenCouncil(term);
  // The council in office with no saved members: the site shows the first
  // council member as its president; the name here is only the fallback.
  const presidentFromCouncil = openCouncil && term.members.length === 0 && !fields.isCommittee;

  const textInput = (opts: {
    id: string;
    label: string;
    value: string;
    max: number;
    lang: "ar" | "en";
    onChange: (v: string) => void;
    required?: boolean;
    invalid?: boolean;
    hint?: string;
    describedBy?: string;
    field?: string;
    multiline?: boolean;
  }) => (
    <div className="min-w-0">
      <label htmlFor={opts.id} className="block font-medium">
        {opts.label}
      </label>
      {(() => {
        const props = {
          id: opts.id,
          lang: opts.lang,
          dir: opts.lang === "ar" ? ("rtl" as const) : ("ltr" as const),
          maxLength: opts.max,
          readOnly,
          value: opts.value,
          "data-field": opts.field,
          "aria-required": opts.required || undefined,
          "aria-invalid": opts.invalid || undefined,
          "aria-describedby": opts.describedBy ? `${opts.describedBy} ${opts.id}-hint` : `${opts.id}-hint`,
          onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => opts.onChange(e.target.value),
        };
        return opts.multiline ? (
          <textarea {...props} rows={3} className={`${inputClass} leading-relaxed`} />
        ) : (
          <input {...props} type="text" autoComplete="off" className={inputClass} />
        );
      })()}
      <p id={`${opts.id}-hint`} className="mt-1 text-sm text-ink/70">
        {opts.hint ? `${opts.hint} ` : ""}
        {chars(opts.value, opts.max)}
      </p>
    </div>
  );

  const rowButtons = (prefix: "a" | "m", key: number, index: number, total: number, label: string, onMove: (d: -1 | 1) => void, onRemove: () => void) => (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        data-move={`${prefix}${key}:up`}
        disabled={readOnly || index === 0}
        aria-label={t("moveUpLabel", { item: label })}
        onClick={() => onMove(-1)}
        className={smallButton}
      >
        {t("moveUp")}
      </button>
      <button
        type="button"
        data-move={`${prefix}${key}:down`}
        disabled={readOnly || index === total - 1}
        aria-label={t("moveDownLabel", { item: label })}
        onClick={() => onMove(1)}
        className={smallButton}
      >
        {t("moveDown")}
      </button>
      <button
        type="button"
        data-remove={`${prefix}${key}`}
        disabled={readOnly}
        aria-label={t("removeLabel", { item: label })}
        onClick={onRemove}
        className={`${smallButton} border-alert-danger text-alert-danger`}
      >
        {t("remove")}
      </button>
    </div>
  );

  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault();
        if (!readOnly && !waiting && !conflict) void save();
      }}
      noValidate
      className="max-w-4xl"
    >
      <div className="mb-2">{backLink}</div>
      <h1 className="text-2xl font-bold md:text-3xl">{term ? t("editTitle") : t("createTitle")}</h1>
      {term && (
        <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span className="font-semibold text-clay">{termPeriod(term, locale, today)}</span>
          <span className="inline-flex items-center gap-2 font-medium">
            <span aria-hidden className={`size-2 shrink-0 rounded-full ${term.isPublished ? "bg-pine" : "bg-ink/30"}`} />
            {term.isPublished ? t("published") : t("unpublished")}
          </span>
        </p>
      )}
      {!term && <p className="mt-2 max-w-prose text-ink/80">{t("createHint")}</p>}

      {/* ---------- Period and president ---------- */}
      <fieldset className="mt-8 border-t border-line pt-6">
        <legend className="sr-only">{t("periodTitle")}</legend>
        <h2 aria-hidden className="font-medium">
          {t("periodTitle")}
        </h2>
        <div className="mt-4 grid max-w-xl gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor={`${uid}-start`} className="block font-medium">
              {t("startYear")}
            </label>
            <input
              id={`${uid}-start`}
              type="text"
              inputMode="numeric"
              dir="ltr"
              maxLength={4}
              autoComplete="off"
              readOnly={readOnly}
              aria-required
              aria-invalid={invalid.has("startYear") || undefined}
              aria-describedby={`${uid}-start-hint`}
              value={fields.startYear}
              onChange={(e) => setField("startYear", e.target.value)}
              className={inputClass}
            />
            <p id={`${uid}-start-hint`} className="mt-1 text-sm text-ink/70">
              {t("startYearHint", { min: formatYear(L.firstYear, locale), max: formatYear(nextYear, locale) })}
            </p>
          </div>
          <div>
            <label htmlFor={`${uid}-end`} className="block font-medium">
              {t("endYear")}
            </label>
            <input
              id={`${uid}-end`}
              type="text"
              inputMode="numeric"
              dir="ltr"
              maxLength={4}
              autoComplete="off"
              readOnly={readOnly}
              aria-invalid={invalid.has("endYear") || undefined}
              aria-describedby={`${uid}-end-hint`}
              value={fields.endYear}
              onChange={(e) => setField("endYear", e.target.value)}
              className={inputClass}
            />
            <p id={`${uid}-end-hint`} className="mt-1 text-sm text-ink/70">
              {t("endYearHint")}
            </p>
          </div>
        </div>
        <label className="mt-5 inline-flex min-h-11 items-center gap-3 font-medium">
          <input
            type="checkbox"
            checked={fields.isCommittee}
            disabled={readOnly}
            aria-describedby={`${uid}-committee-hint`}
            onChange={(e) => setField("isCommittee", e.target.checked)}
            className="size-5 accent-pine"
          />
          {t("isCommittee")}
        </label>
        <p id={`${uid}-committee-hint`} className="max-w-prose text-sm text-ink/70">
          {t("isCommitteeHint")}
        </p>

        <div className="mt-6 grid gap-5 md:grid-cols-2">
          {presidentFromCouncil && (
            <p id={`${uid}-pres-note`} className="max-w-prose border-s-4 border-gold bg-stone px-4 py-3 text-sm md:col-span-2">
              {t("presidentFromCouncil")}
            </p>
          )}
          {textInput({
            id: `${uid}-par`,
            label: fields.isCommittee ? t("committeeNameAr") : t("presidentAr"),
            value: fields.presidentAr,
            max: L.president,
            lang: "ar",
            required: true,
            invalid: invalid.has("presidentAr"),
            hint: t("requiredHint"),
            describedBy: presidentFromCouncil ? `${uid}-pres-note` : undefined,
            onChange: (v) => setField("presidentAr", v),
          })}
          {textInput({
            id: `${uid}-pen`,
            label: fields.isCommittee ? t("committeeNameEn") : t("presidentEn"),
            value: fields.presidentEn,
            max: L.president,
            lang: "en",
            hint: t("englishOptional"),
            describedBy: presidentFromCouncil ? `${uid}-pres-note` : undefined,
            onChange: (v) => setField("presidentEn", v),
          })}
          {textInput({
            id: `${uid}-nar`,
            label: t("noteAr"),
            value: fields.noteAr,
            max: L.note,
            lang: "ar",
            multiline: true,
            hint: t("noteHint"),
            onChange: (v) => setField("noteAr", v),
          })}
          {textInput({
            id: `${uid}-nen`,
            label: t("noteEn"),
            value: fields.noteEn,
            max: L.note,
            lang: "en",
            multiline: true,
            hint: t("englishOptional"),
            onChange: (v) => setField("noteEn", v),
          })}
        </div>
      </fieldset>

      {/* ---------- Achievements ---------- */}
      <section aria-labelledby={`${uid}-ach-title`} className="mt-10 border-t border-line pt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id={`${uid}-ach-title`} className="text-lg font-bold">
            {t("achievementsTitle")}
          </h2>
          <span className="text-sm tabular-nums text-ink/70" aria-live="polite">
            {t("counter", { n: num(achievements.length), max: num(L.achievements) })}
          </span>
        </div>
        <p className="mt-1 max-w-prose text-sm text-ink/70">{t("achievementsHint")}</p>
        {achievements.length === 0 && <p className="mt-4 text-ink/80">{t("achievementsEmpty")}</p>}
        <ol className="mt-4 grid gap-4">
          {achievements.map((a, i) => {
            const label = t("achievementN", { n: num(i + 1) });
            return (
              <li
                key={a.key}
                className={`rounded-card border p-4 ${invalid.has(`a${a.key}`) ? "border-alert-danger" : "border-line"} ${i === 0 ? "bg-stone/60" : "bg-paper"}`}
              >
                <p className="flex flex-wrap items-center gap-x-3 font-semibold">
                  {label}
                  {i === 0 && (
                    <span className="rounded-full border border-gold bg-paper px-2.5 py-0.5 text-xs font-semibold text-clay">
                      {t("highlight")}
                    </span>
                  )}
                </p>
                <div className="mt-3 grid gap-4 md:grid-cols-2">
                  {textInput({
                    id: `${uid}-a${a.key}-ar`,
                    field: `a${a.key}-ar`,
                    label: t("textAr"),
                    value: a.textAr,
                    max: L.achievement,
                    lang: "ar",
                    required: true,
                    invalid: invalid.has(`a${a.key}`),
                    onChange: (v) => setAchievements((l) => l.map((x) => (x.key === a.key ? { ...x, textAr: v } : x))),
                  })}
                  {textInput({
                    id: `${uid}-a${a.key}-en`,
                    label: t("textEn"),
                    value: a.textEn,
                    max: L.achievement,
                    lang: "en",
                    onChange: (v) => setAchievements((l) => l.map((x) => (x.key === a.key ? { ...x, textEn: v } : x))),
                  })}
                </div>
                <div className="mt-3">
                  {rowButtons(
                    "a",
                    a.key,
                    i,
                    achievements.length,
                    label,
                    (d) => moveRow(achievements, setAchievements, i, d, "a"),
                    () => removeRow(achievements, setAchievements, i, "a"),
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        <button
          type="button"
          data-add="a"
          disabled={readOnly || achievements.length >= L.achievements}
          onClick={() => {
            const key = newKey();
            setAchievements((l) => [...l, { key, textAr: "", textEn: "" }]);
            focusSoon(`[data-field="a${key}-ar"]`);
          }}
          className={`${outlineButton} mt-4`}
        >
          {t("addAchievement")}
        </button>
        {achievements.length >= L.achievements && (
          <p className="mt-2 text-sm text-ink/70">{t("achievementsFull", { max: num(L.achievements) })}</p>
        )}
      </section>

      {/* ---------- Members ---------- */}
      <section aria-labelledby={`${uid}-mem-title`} className="mt-10 border-t border-line pt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id={`${uid}-mem-title`} className="text-lg font-bold">
            {t("membersTitle")}
          </h2>
          <span className="text-sm tabular-nums text-ink/70" aria-live="polite">
            {t("counter", { n: num(members.length), max: num(L.members) })}
          </span>
        </div>
        <p className="mt-1 max-w-prose text-sm text-ink/70">
          {openCouncil ? t("membersHintOpen") : t("membersHint")}
        </p>

        {openCouncil && (
          <div className="mt-4 max-w-prose border-s-4 border-gold bg-stone px-4 py-3">
            <p className="text-sm">{t("copyHint")}</p>
            {!confirmCopy && (
              <button
                ref={copyBtnRef}
                type="button"
                disabled={readOnly || waiting}
                onClick={() => (members.length > 0 ? setConfirmCopy(true) : void copyCouncil())}
                className={`${outlineButton} mt-3`}
              >
                {busy === "copy" ? t("copying") : t("copyCouncil")}
              </button>
            )}
            {confirmCopy && (
              <ConfirmPanel
                label={t("copyCouncil")}
                message={t("copyReplaceConfirm", { n: num(members.length) })}
                yesLabel={t("copyReplaceYes")}
                cancelLabel={t("cancel")}
                tone="neutral"
                busy={readOnly}
                onYes={() => void copyCouncil()}
                onCancel={() => {
                  setConfirmCopy(false);
                  focusLater(copyBtnRef);
                }}
              />
            )}
          </div>
        )}

        {members.length === 0 && <p className="mt-4 text-ink/80">{openCouncil ? t("membersEmptyOpen") : t("membersEmpty")}</p>}
        <ol className="mt-4 grid gap-4">
          {members.map((m, i) => {
            const label = t("memberN", { n: num(i + 1) });
            const bad = invalid.has(`m${m.key}`) || invalid.has(`r${m.key}`);
            const update = (patch: Partial<Member>) =>
              setMembers((l) => l.map((x) => (x.key === m.key ? { ...x, ...patch } : x)));
            return (
              <li key={m.key} className={`rounded-card border bg-paper p-4 ${bad ? "border-alert-danger" : "border-line"}`}>
                <p className="font-semibold">{label}</p>
                <div className="mt-3 grid gap-4 md:grid-cols-2">
                  {textInput({
                    id: `${uid}-m${m.key}-nar`,
                    field: `m${m.key}-nameAr`,
                    label: t("nameAr"),
                    value: m.nameAr,
                    max: L.memberName,
                    lang: "ar",
                    required: true,
                    invalid: invalid.has(`m${m.key}`),
                    onChange: (v) => update({ nameAr: v }),
                  })}
                  {textInput({
                    id: `${uid}-m${m.key}-nen`,
                    label: t("nameEn"),
                    value: m.nameEn,
                    max: L.memberName,
                    lang: "en",
                    onChange: (v) => update({ nameEn: v }),
                  })}
                  {textInput({
                    id: `${uid}-m${m.key}-rar`,
                    field: `m${m.key}-roleAr`,
                    label: t("roleAr"),
                    value: m.roleAr,
                    max: Math.max(L.memberRole, m.roleAr.length),
                    lang: "ar",
                    invalid: invalid.has(`r${m.key}`) && m.roleAr.length > L.memberRole,
                    hint: t("optional"),
                    onChange: (v) => update({ roleAr: v }),
                  })}
                  {textInput({
                    id: `${uid}-m${m.key}-ren`,
                    label: t("roleEn"),
                    value: m.roleEn,
                    max: Math.max(L.memberRole, m.roleEn.length),
                    lang: "en",
                    invalid: invalid.has(`r${m.key}`) && m.roleEn.length > L.memberRole,
                    hint: t("optional"),
                    onChange: (v) => update({ roleEn: v }),
                  })}
                </div>
                <div className="mt-3">
                  {rowButtons(
                    "m",
                    m.key,
                    i,
                    members.length,
                    label,
                    (d) => moveRow(members, setMembers, i, d, "m"),
                    () => removeRow(members, setMembers, i, "m"),
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        <button
          type="button"
          data-add="m"
          disabled={readOnly || members.length >= L.members}
          onClick={() => {
            const key = newKey();
            setMembers((l) => [...l, { key, nameAr: "", nameEn: "", roleAr: "", roleEn: "" }]);
            focusSoon(`[data-field="m${key}-nameAr"]`);
          }}
          className={`${outlineButton} mt-4`}
        >
          {t("addMember")}
        </button>
        {members.length >= L.members && (
          <p className="mt-2 text-sm text-ink/70">{t("membersFull", { max: num(L.members) })}</p>
        )}
      </section>

      {/* ---------- Messages and actions ---------- */}
      <div className="mt-10 border-t border-line pt-6">
        <div ref={statusRef} tabIndex={-1} aria-live="polite" role="status" className="outline-none empty:hidden">
          {success && <p className="mb-4 font-medium text-pine">{success}</p>}
          {dirty && !success && !error && <p className="mb-4 text-sm text-ink/70">{tf("unsaved")}</p>}
          {error && (
            <p role="alert" className="mb-4 border-s-4 border-alert-danger bg-stone px-4 py-3 text-alert-danger">
              <span className="sr-only">{tf("errorTitle")}: </span>
              {/* The API's own messages are in English: give them their own direction. */}
              <span dir="auto">{error}</span>
            </p>
          )}
        </div>
        {rate && (
          <div className="mb-4">
            <ProblemNotice problem={rate} onRateDone={() => setRate(null)} />
          </div>
        )}
        <ConflictNotice
          open={conflict}
          title={t("conflictTitle")}
          text={t("conflictText")}
          loadLatest={tf("loadLatest")}
          loadLatestConfirm={tf("loadLatestConfirm")}
          loadLatestYes={tf("loadLatestYes")}
          loadingLatest={tf("loadingLatest")}
          cancel={t("cancel")}
          reloading={reloading}
          onLoadLatest={loadLatest}
        />
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={readOnly || waiting || conflict} className={primaryButton}>
            {busy === "save" ? t("saving") : t("save")}
          </button>
          <Link href="/admin/municipal-history" className={neutralButton}>
            {t("backToList")}
          </Link>
        </div>
        {!term && <p className="mt-3 text-sm text-ink/70">{t("publishAfterSave")}</p>}
      </div>
    </form>
  );
}
