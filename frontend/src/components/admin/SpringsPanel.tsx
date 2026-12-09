"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { SiteImage, smallImage } from "@/components/SiteImage";
import { isPlaceCategory, PLACE_CATEGORIES, type PlaceCategory } from "@/config/places";
import {
  deleteSpring,
  listSprings,
  moveSpring,
  publishSpring,
  unpublishSpring,
  type AdminSpringDto,
} from "@/lib/admin-api";
import { coverUrl } from "@/lib/cover";
import { formatNumber } from "@/lib/numbers";
import { toProblem, type Problem } from "@/lib/problem";
import { dangerButton, neutralButton, primaryButton } from "./AdminControls";
import { Modal, useModalClose } from "./Modal";
import { isRateLimited, ProblemNotice } from "./ProblemNotice";
import { SpringDialog } from "./SpringDialog";

const smallButton =
  "inline-flex min-h-11 items-center justify-center rounded-control border px-4 font-medium disabled:cursor-not-allowed disabled:opacity-50";

// The places to see of the Discover page (Admins and Editors; the API calls
// them springs): display order, category, published or not, and every action.
// Same layout as the council list. The category filter only hides rows: the
// numbers and moving up/down always follow the full list order.
export function SpringsPanel() {
  const t = useTranslations("Admin.discover");
  const locale = useLocale();
  const num = (value: number) => formatNumber(value, locale);
  const uid = useId();
  const [attempt, setAttempt] = useState(0);
  const [springs, setSprings] = useState<AdminSpringDto[] | null>(null);
  const [loadProblem, setLoadProblem] = useState<Problem | null>(null);
  // Which dialog is open: "add", a spring id (edit), or none.
  const [dialog, setDialog] = useState<"add" | string | null>(null);
  const [deleting, setDeleting] = useState<AdminSpringDto | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | PlaceCategory>("all");
  const listRef = useRef<HTMLUListElement | null>(null);
  // After a move, put focus back on the same spring's move button.
  const [focusMove, setFocusMove] = useState<{ id: string; dir: "up" | "down"; n: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    listSprings().then(
      (list) => {
        if (cancelled) return;
        setSprings(list);
        setLoadProblem(null);
      },
      (e) => !cancelled && setLoadProblem(toProblem(e)),
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  useEffect(() => {
    if (!focusMove) return;
    const root = listRef.current;
    const pick = (dir: string) => root?.querySelector<HTMLButtonElement>(`[data-move="${focusMove.id}:${dir}"]`);
    const first = pick(focusMove.dir);
    // The button that was pressed is disabled once the spring reaches an end.
    const target = first && !first.disabled ? first : pick(focusMove.dir === "up" ? "down" : "up");
    target?.focus();
  }, [focusMove]);

  const upsert = (s: AdminSpringDto) =>
    setSprings((list) =>
      list ? (list.some((x) => x.id === s.id) ? list.map((x) => (x.id === s.id ? s : x)) : [...list, s]) : [s],
    );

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

  function move(s: AdminSpringDto, dir: "up" | "down") {
    return act(s.id, async () => {
      // The API swaps it with its neighbour and answers with this spring only:
      // the list is read again for the new order.
      await moveSpring(s.id, dir);
      const list = await listSprings();
      setSprings(list);
      const position = list.findIndex((x) => x.id === s.id) + 1;
      setNotice(t("movedOk", { name: s.nameAr, position: num(position), total: num(list.length) }));
      setFocusMove((f) => ({ id: s.id, dir, n: (f?.n ?? 0) + 1 }));
    });
  }

  function toggle(s: AdminSpringDto) {
    return act(s.id, async () => {
      upsert(s.isPublished ? await unpublishSpring(s.id) : await publishSpring(s.id));
      setNotice(t(s.isPublished ? "unpublishedOk" : "publishedOk", { name: s.nameAr }));
    });
  }

  const categoryOf = (s: AdminSpringDto): PlaceCategory => (isPlaceCategory(s.category) ? s.category : "spring");
  const shown = springs?.filter((s) => filter === "all" || categoryOf(s) === filter) ?? null;

  const editing =
    typeof dialog === "string" && dialog !== "add" ? springs?.find((s) => s.id === dialog) : undefined;

  return (
    <section aria-labelledby={`${uid}-title`} className="mt-10 border-t border-line pt-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id={`${uid}-title`} className="text-xl font-bold">
          {t("springsTitle")}
        </h2>
        <button type="button" onClick={() => setDialog("add")} className={primaryButton}>
          {t("add")}
        </button>
      </div>
      <p className="mt-2 max-w-prose text-ink/80">{t("springsIntro")}</p>

      <div aria-live="polite" role="status" className="empty:hidden">
        {notice && <p className="mt-6 font-medium text-pine">{notice}</p>}
        {springs === null && !loadProblem && <p className="mt-8 text-ink/70">{t("loading")}</p>}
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

      {springs && springs.length === 0 && <p className="mt-8 text-ink/80">{t("empty")}</p>}

      {springs && springs.length > 0 && (
        <div role="group" aria-label={t("filterLabel")} className="mt-8 flex flex-wrap gap-2">
          {(["all", ...PLACE_CATEGORIES] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={`inline-flex min-h-11 items-center rounded-control border px-4 text-sm font-medium ${
                filter === key ? "border-ink bg-ink text-paper" : "border-ink/40 bg-paper"
              }`}
            >
              {t(`filters.${key}`)}
            </button>
          ))}
        </div>
      )}

      {shown && springs && springs.length > 0 && shown.length === 0 && (
        <p className="mt-6 text-ink/80">{t("filterEmpty")}</p>
      )}

      {springs && shown && shown.length > 0 && (
        <ul ref={listRef} aria-label={t("listLabel")} className="mt-6 border-t border-line">
          {shown.map((s) => {
            // The place in the full list (the filter only hides rows).
            const i = springs.indexOf(s);
            const busy = busyId !== null;
            const waiting = isRateLimited(problem);
            const thumb = coverUrl(s.photos[0]?.url);
            return (
              <li key={s.id} className="border-b border-line py-5" data-spring={s.id}>
                <div className="flex gap-4">
                  <div className="relative aspect-[4/3] w-24 shrink-0 overflow-hidden rounded-card bg-stone">
                    {thumb && <SiteImage src={smallImage(thumb)} alt="" fill sizes="6rem" className="object-cover" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-baseline gap-x-3">
                      <span className="text-sm text-ink/60">{num(i + 1)}</span>
                      <span
                        data-category={categoryOf(s)}
                        className="inline-flex items-center rounded-full border border-clay/60 px-2.5 py-0.5 text-xs font-semibold text-clay"
                      >
                        {t(`categories.${categoryOf(s)}`)}
                      </span>
                      <span lang="ar" dir="rtl" className="text-lg font-bold break-words">
                        {s.nameAr}
                      </span>
                    </p>
                    <p lang="en" dir="ltr" className="mt-1 text-start text-sm text-ink/70">
                      {s.nameEn ?? <span className="text-ink/60">{t("noEnglish")}</span>}
                    </p>
                    <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-medium">
                      <span className="inline-flex items-center gap-2">
                        <span
                          aria-hidden
                          className={`size-2 shrink-0 rounded-full ${s.isPublished ? "bg-pine" : "bg-ink/30"}`}
                        />
                        {s.isPublished ? t("published") : t("unpublished")}
                      </span>
                      <span className="font-normal text-ink/70">
                        {t("photoCount", { count: s.photos.length, n: num(s.photos.length) })}
                      </span>
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={t("editLabel", { name: s.nameAr })}
                    onClick={() => setDialog(s.id)}
                    className={`${smallButton} border-pine bg-paper text-pine`}
                  >
                    {t("edit")}
                  </button>
                  <button
                    type="button"
                    data-move={`${s.id}:up`}
                    disabled={busy || waiting || i === 0}
                    aria-label={t("moveUpLabel", { name: s.nameAr })}
                    onClick={() => move(s, "up")}
                    className={`${smallButton} border-ink/40 bg-paper`}
                  >
                    {t("moveUp")}
                  </button>
                  <button
                    type="button"
                    data-move={`${s.id}:down`}
                    disabled={busy || waiting || i === springs.length - 1}
                    aria-label={t("moveDownLabel", { name: s.nameAr })}
                    onClick={() => move(s, "down")}
                    className={`${smallButton} border-ink/40 bg-paper`}
                  >
                    {t("moveDown")}
                  </button>
                  <button
                    type="button"
                    disabled={busy || waiting}
                    aria-label={t(s.isPublished ? "unpublishLabel" : "publishLabel", { name: s.nameAr })}
                    onClick={() => toggle(s)}
                    className={`${smallButton} border-ink/40 bg-paper`}
                  >
                    {s.isPublished ? t("unpublish") : t("publish")}
                  </button>
                  <button
                    type="button"
                    disabled={busy || waiting}
                    aria-label={t("deleteLabel", { name: s.nameAr })}
                    onClick={() => setDeleting(s)}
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

      {(dialog === "add" || editing) && (
        <SpringDialog
          key="spring-dialog"
          initial={editing ?? null}
          onChange={(s) => {
            upsert(s);
            // After adding, the dialog continues as the edit dialog of that spring.
            setDialog((d) => (d === "add" ? s.id : d));
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {deleting && (
        <DeleteSpringDialog
          spring={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setSprings((list) => list?.filter((x) => x.id !== deleting.id) ?? null);
            setNotice(t("deletedOk", { name: deleting.nameAr }));
          }}
        />
      )}
    </section>
  );
}

// Same confirmation as DeleteNewsDialog: names the spring, says what is lost,
// starts on the harmless button and keeps the API's message if it refuses.
function DeleteSpringDialog({
  spring,
  onClose,
  onDeleted,
}: {
  spring: AdminSpringDto;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const t = useTranslations("Admin.discover");
  return (
    <Modal title={t("deleteTitle")} onClose={onClose}>
      <DeleteBody spring={spring} onDeleted={onDeleted} />
    </Modal>
  );
}

function DeleteBody({ spring, onDeleted }: { spring: AdminSpringDto; onDeleted: () => void }) {
  const t = useTranslations("Admin.discover");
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
      await deleteSpring(spring.id);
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
          spring: spring.nameAr,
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
