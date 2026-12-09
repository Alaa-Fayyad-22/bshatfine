"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { isPlaceCategory, PLACE_CATEGORIES } from "@/config/places";
import { formatNumber } from "@/lib/numbers";
import {
  AdminApiError,
  createSpring,
  getSpring,
  SPRING_DESCRIPTION_MAX,
  SPRING_NAME_MAX,
  updateSpring,
  type AdminSpringDto,
  type SpringInput,
} from "@/lib/admin-api";
import { rateProblem, type Problem } from "@/lib/problem";
import { ConflictNotice, inputClass, neutralButton, primaryButton } from "./AdminControls";
import { Modal, useModalClose } from "./Modal";
import { isRateLimited, ProblemNotice } from "./ProblemNotice";
import { SpringPhotos } from "./SpringPhotos";

type Values = SpringInput;
// A new place starts without a category: the editor has to choose one.
const emptyValues: Values = { category: "", nameAr: "", nameEn: "", descriptionAr: "", descriptionEn: "" };

function toValues(s: AdminSpringDto): Values {
  return {
    category: isPlaceCategory(s.category) ? s.category : "spring",
    nameAr: s.nameAr,
    nameEn: s.nameEn ?? "",
    descriptionAr: s.descriptionAr,
    descriptionEn: s.descriptionEn ?? "",
  };
}

// Add / edit one place to see (a spring, heritage site or other site) in a native <dialog>, like the council member dialog.
// Adding saves the spring and then stays open in edit mode, because photos need
// a saved spring. Every photo change returns the spring with a new version: it
// is adopted (keeping whatever is typed), so the next text save is not a 409.
export function SpringDialog({
  initial,
  onChange,
  onClose,
}: {
  // null: add a new spring.
  initial: AdminSpringDto | null;
  // Called with every up-to-date spring the API returns, to refresh the list.
  onChange: (spring: AdminSpringDto) => void;
  onClose: () => void;
}) {
  const t = useTranslations("Admin.discover");
  const [saved, setSaved] = useState(initial !== null);
  return (
    <Modal title={saved ? t("editTitle") : t("addTitle")} onClose={onClose} wide>
      <Body initial={initial} onChange={onChange} onCreated={() => setSaved(true)} />
    </Modal>
  );
}

function Body({
  initial,
  onChange,
  onCreated,
}: {
  initial: AdminSpringDto | null;
  onChange: (spring: AdminSpringDto) => void;
  onCreated: () => void;
}) {
  const t = useTranslations("Admin.discover");
  const tf = useTranslations("Admin.form");
  const locale = useLocale();
  const num = (value: number) => formatNumber(value, locale);
  const close = useModalClose();
  const uid = useId();

  const [spring, setSpring] = useState<AdminSpringDto | null>(initial);
  const [values, setValues] = useState<Values>(initial ? toValues(initial) : emptyValues);
  const [baseline, setBaseline] = useState(JSON.stringify(values));
  const [busy, setBusy] = useState(false);
  const [photosBusy, setPhotosBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [rate, setRate] = useState<Problem | null>(null);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [missing, setMissing] = useState<{ category?: true; nameAr?: true; descriptionAr?: true }>({});
  const nameArRef = useRef<HTMLInputElement | null>(null);
  const descriptionArRef = useRef<HTMLTextAreaElement | null>(null);
  const categoryRef = useRef<HTMLSelectElement | null>(null);

  const waiting = isRateLimited(rate);
  const locked = busy || photosBusy;
  const dirty = JSON.stringify(values) !== baseline;

  // The dialog is opened by the parent's effect, which runs after this one.
  useEffect(() => {
    const timer = setTimeout(() => categoryRef.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, []);

  function adopt(dto: AdminSpringDto, { resetForm }: { resetForm: boolean }) {
    setSpring(dto);
    onChange(dto);
    if (resetForm) {
      const v = toValues(dto);
      setValues(v);
      setBaseline(JSON.stringify(v));
      setConflict(false);
    }
  }

  function describe(e: unknown): string {
    if (e instanceof AdminApiError) return e.detail ?? tf("apiError", { status: num(e.status) });
    return tf("networkError");
  }

  async function save() {
    const missingNow = {
      ...(isPlaceCategory(values.category) ? {} : { category: true as const }),
      ...(values.nameAr.trim() ? {} : { nameAr: true as const }),
      ...(values.descriptionAr.trim() ? {} : { descriptionAr: true as const }),
    };
    setMissing(missingNow);
    if (missingNow.category) {
      setError(t("categoryRequired"));
      return categoryRef.current?.focus();
    }
    if (missingNow.nameAr) {
      setError(t("nameArRequired"));
      return nameArRef.current?.focus();
    }
    if (missingNow.descriptionAr) {
      setError(t("descriptionArRequired"));
      return descriptionArRef.current?.focus();
    }
    setBusy(true);
    setError(null);
    setRate(null);
    setSuccess(null);
    try {
      if (spring) {
        adopt(await updateSpring(spring.id, values, spring.version), { resetForm: true });
        setSuccess(t("savedOk"));
      } else {
        const created = await createSpring(values);
        adopt(created, { resetForm: true });
        onCreated();
        setSuccess(t("createdOk", { name: created.nameAr }));
      }
    } catch (e) {
      if (e instanceof AdminApiError && e.status === 429) setRate(rateProblem(e.retryAfter));
      else if (e instanceof AdminApiError && e.status === 409) setConflict(true);
      else setError(describe(e));
    } finally {
      setBusy(false);
    }
  }

  async function loadLatest() {
    if (!spring) return;
    setReloading(true);
    try {
      const latest = await getSpring(spring.id);
      if (!latest) {
        setError(t("gone"));
        setConflict(false);
        return;
      }
      adopt(latest, { resetForm: true });
      setError(null);
      setSuccess(tf("latestLoadedOk"));
    } catch (e) {
      setError(describe(e));
    } finally {
      setReloading(false);
    }
  }

  const field = (
    name: keyof Values,
    label: string,
    opts: {
      required?: boolean;
      inputRef?: React.RefObject<HTMLInputElement | null>;
      areaRef?: React.RefObject<HTMLTextAreaElement | null>;
    } = {},
  ) => {
    const id = `${uid}-${name}`;
    const ar = name.endsWith("Ar");
    const multiline = name.startsWith("description");
    const max = multiline ? SPRING_DESCRIPTION_MAX : SPRING_NAME_MAX;
    const props = {
      id,
      lang: ar ? "ar" : "en",
      dir: ar ? ("rtl" as const) : ("ltr" as const),
      maxLength: max,
      readOnly: locked,
      required: opts.required,
      "aria-required": opts.required || undefined,
      "aria-invalid": (missing as Record<string, true | undefined>)[name] || undefined,
      "aria-describedby": `${id}-hint`,
      value: values[name],
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        setValues((v) => ({ ...v, [name]: e.target.value })),
    };
    return (
      <div>
        <label htmlFor={id} className="block font-medium">
          {label}
        </label>
        {multiline ? (
          <textarea {...props} ref={opts.areaRef} rows={5} className={`${inputClass} leading-relaxed`} />
        ) : (
          <input {...props} ref={opts.inputRef} type="text" autoComplete="off" className={inputClass} />
        )}
        <p id={`${id}-hint`} className="mt-1 text-sm text-ink/70">
          {opts.required ? `${t("requiredHint")} ` : `${t("englishOptional")} `}
          {t("chars", { count: num(values[name].length), max: num(max) })}
        </p>
      </div>
    );
  };

  return (
    <div className="mt-4">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!locked && !waiting) void save();
        }}
        className="grid gap-5"
      >
        <div className="max-w-sm">
          <label htmlFor={`${uid}-category`} className="block font-medium">
            {t("category")}
          </label>
          <select
            ref={categoryRef}
            id={`${uid}-category`}
            required
            aria-required
            aria-invalid={missing.category || undefined}
            aria-describedby={`${uid}-category-hint`}
            disabled={locked}
            value={values.category}
            onChange={(e) => setValues((v) => ({ ...v, category: e.target.value }))}
            className={inputClass}
          >
            {/* Only while adding: an existing place always has a category. */}
            {!isPlaceCategory(values.category) && (
              <option value="" disabled>
                {t("categoryPlaceholder")}
              </option>
            )}
            {PLACE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {t(`categories.${c}`)}
              </option>
            ))}
          </select>
          <p id={`${uid}-category-hint`} className="mt-1 text-sm text-ink/70">
            {t("categoryHint")}
          </p>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          {field("nameAr", t("nameAr"), { required: true, inputRef: nameArRef })}
          {field("nameEn", t("nameEn"))}
          {field("descriptionAr", t("descriptionAr"), { required: true, areaRef: descriptionArRef })}
          {field("descriptionEn", t("descriptionEn"))}
        </div>

        <div aria-live="polite" role="status" className="empty:hidden">
          {success && <p className="font-medium text-pine">{success}</p>}
          {dirty && !success && !error && <p className="text-sm text-ink/70">{tf("unsaved")}</p>}
        </div>
        {error && (
          <p role="alert" className="border-s-4 border-alert-danger bg-stone px-4 py-3 text-alert-danger">
            <span className="sr-only">{tf("errorTitle")}: </span>
            {error}
          </p>
        )}
        {rate && <ProblemNotice problem={rate} onRateDone={() => setRate(null)} />}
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

        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={locked || waiting || conflict} className={primaryButton}>
            {busy ? tf("saving") : t("saveSpring")}
          </button>
          <button type="button" onClick={close} disabled={locked} className={neutralButton}>
            {t("close")}
          </button>
        </div>
      </form>

      <SpringPhotos
        spring={spring}
        locked={busy}
        onChange={(dto) => adopt(dto, { resetForm: false })}
        onBusyChange={setPhotosBusy}
      />
    </div>
  );
}
