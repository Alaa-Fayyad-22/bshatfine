"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { SiteImage, smallImage } from "@/components/SiteImage";
import {
  addNewsPhoto,
  AdminApiError,
  coverUrl,
  isPayloadTooLarge,
  moveNewsPhoto,
  NEWS_PHOTOS_MAX,
  removeNewsPhoto,
  type AdminNewsDto,
} from "@/lib/admin-api";
import { PHOTO_ACCEPT, PHOTO_ERROR_KEYS, prepareImage } from "@/lib/prepare-image";
import { FALLBACK_RETRY_SECONDS } from "@/lib/rate-limit";
import { formatNumber } from "@/lib/numbers";

// One file of the upload queue, shown with its name and what happened to it.
type QueueItem = {
  key: number;
  name: string;
  state: "pending" | "preparing" | "uploading" | "done" | "failed" | "cancelled";
  error?: string;
};

// A photo action on one thumbnail (move or delete), running.
type Pending = { photoId: string; kind: "up" | "down" | "delete" } | null;

// Ref callback for the inline delete confirmation: focus it when it appears.
// Defined outside the component so React calls it only on mount.
const focusOnMount = (el: HTMLElement | null) => el?.focus();

const button =
  "inline-flex min-h-11 items-center justify-center rounded-control border px-4 font-semibold disabled:cursor-not-allowed disabled:opacity-50";
const iconButton =
  "inline-flex size-11 items-center justify-center rounded-control border border-ink/40 bg-paper text-lg font-semibold disabled:cursor-not-allowed disabled:opacity-40";

// The photos of a news article: the first one is the cover. Photos are added
// one at a time (the API's upload rate limit is per user, and each upload
// changes the article's version), moved one place at a time and deleted after
// an in-page confirmation. Every answer is the whole article: `onChange` hands
// it to the form, which adopts its new version so the next text save does not
// get a 409.
export function NewsPhotos({
  article,
  locked,
  onChange,
  onBusyChange,
}: {
  // null: a new article that has not been saved yet.
  article: AdminNewsDto | null;
  // Another action of the form is running (or a rate limit is counting down).
  locked: boolean;
  onChange: (dto: AdminNewsDto) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const t = useTranslations("Admin.form");
  const locale = useLocale();
  const num = (value: number) => formatNumber(value, locale);
  const uid = useId();

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [running, setRunning] = useState(false);
  const [current, setCurrent] = useState(0); // 1-based position in the queue
  const [waitLeft, setWaitLeft] = useState<number | null>(null); // 429: seconds left
  const [skipped, setSkipped] = useState(0);
  const [pending, setPending] = useState<Pending>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const gridRef = useRef<HTMLOListElement | null>(null);
  const addBtnRef = useRef<HTMLButtonElement | null>(null);
  // Cancelling the queue: checked between files, and it also ends a 429 wait.
  const cancelRef = useRef(false);
  const wakeRef = useRef<(() => void) | null>(null);
  // The latest article, for the upload loop (it outlives several renders).
  const articleRef = useRef(article);
  useEffect(() => {
    articleRef.current = article;
  }, [article]);
  // Stop the queue if the page goes away.
  useEffect(
    () => () => {
      cancelRef.current = true;
      wakeRef.current?.();
    },
    [],
  );

  // Focus to restore after the grid re-renders (a moved or deleted photo).
  const [focusTarget, setFocusTarget] = useState<{ selector: string; n: number } | null>(null);
  useEffect(() => {
    if (!focusTarget) return;
    const el = gridRef.current?.querySelector<HTMLElement>(focusTarget.selector);
    (el && !(el as HTMLButtonElement).disabled ? el : addBtnRef.current)?.focus();
  }, [focusTarget]);
  const focusLater = (selector: string) => setFocusTarget((f) => ({ selector, n: (f?.n ?? 0) + 1 }));

  const photos = article?.photos ?? [];
  const archived = article?.status === "Archived";
  const busy = running || pending !== null;
  const disabled = locked || busy;
  const free = NEWS_PHOTOS_MAX - photos.length;

  function setBusy(value: boolean) {
    onBusyChange(value);
  }

  function describe(e: unknown): string {
    if (isPayloadTooLarge(e)) return t("photoUploadTooLarge");
    if (e instanceof AdminApiError) {
      if (e.status === 404) return t("photosNotFound");
      if (e.status === 429) return t("photosRateLimited");
      return e.detail ?? t("apiError", { status: num(e.status) });
    }
    return t("networkError");
  }

  const update = (key: number, patch: Partial<QueueItem>) =>
    setQueue((q) => q.map((item) => (item.key === key ? { ...item, ...patch } : item)));

  // Waits `seconds`, counting down on screen; cancelling the queue ends it early.
  function wait(seconds: number): Promise<void> {
    return new Promise((resolve) => {
      const end = Date.now() + seconds * 1000;
      setWaitLeft(seconds);
      const timer = setInterval(() => {
        const left = Math.ceil((end - Date.now()) / 1000);
        if (left <= 0) finish();
        else setWaitLeft(left);
      }, 250);
      function finish() {
        clearInterval(timer);
        wakeRef.current = null;
        setWaitLeft(null);
        resolve();
      }
      wakeRef.current = finish;
    });
  }

  async function addFiles(picked: File[]) {
    if (fileRef.current) fileRef.current.value = ""; // allow picking the same files again
    const target = articleRef.current;
    if (!target || picked.length === 0) return;

    // Never more than the free places: the rest is reported, not sent.
    const room = Math.max(0, NEWS_PHOTOS_MAX - target.photos.length);
    const files = picked.slice(0, room);
    let key = Date.now();
    const items: QueueItem[] = files.map((f) => ({ key: key++, name: f.name, state: "pending" }));
    setQueue(items);
    setSkipped(picked.length - files.length);
    setError(null);
    setStatus(null);
    setCurrent(0);
    if (files.length === 0) return;

    cancelRef.current = false;
    setRunning(true);
    setBusy(true);
    let added = 0;
    let stopAll = false;
    try {
      for (let i = 0; i < files.length; i++) {
        const item = items[i];
        if (cancelRef.current || stopAll) {
          update(item.key, { state: "cancelled" });
          continue;
        }
        setCurrent(i + 1);
        update(item.key, { state: "preparing" });
        const prepared = await prepareImage(files[i]);
        if (!prepared.ok) {
          update(item.key, { state: "failed", error: t(PHOTO_ERROR_KEYS[prepared.reason]) });
          continue;
        }
        update(item.key, { state: "uploading" });
        // Retried only after a 429, once its Retry-After has passed.
        for (;;) {
          if (cancelRef.current) {
            update(item.key, { state: "cancelled" });
            break;
          }
          try {
            const dto = await addNewsPhoto(target.id, prepared.file);
            onChange(dto);
            added++;
            update(item.key, { state: "done" });
            break;
          } catch (e) {
            if (e instanceof AdminApiError && e.status === 429) {
              await wait(e.retryAfter ?? FALLBACK_RETRY_SECONDS);
              continue;
            }
            update(item.key, { state: "failed", error: describe(e) });
            // The article is gone, or the session ended: the next files would fail the same way.
            if (e instanceof AdminApiError && [401, 403, 404].includes(e.status)) stopAll = true;
            break;
          }
        }
      }
    } finally {
      setRunning(false);
      setBusy(false);
      setWaitLeft(null);
      setStatus(
        cancelRef.current
          ? t("photosQueueCancelled", { count: added, n: num(added) })
          : t("photosQueueDone", { count: added, n: num(added) }),
      );
    }
  }

  function cancelQueue() {
    cancelRef.current = true;
    wakeRef.current?.();
  }

  async function act(photoId: string, kind: "up" | "down" | "delete") {
    const target = articleRef.current;
    if (!target) return;
    setPending({ photoId, kind });
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const dto =
        kind === "delete"
          ? await removeNewsPhoto(target.id, photoId)
          : await moveNewsPhoto(target.id, photoId, kind);
      onChange(dto);
      if (kind === "delete") {
        const index = target.photos.findIndex((p) => p.id === photoId);
        const next = dto.photos[Math.min(index, dto.photos.length - 1)];
        setConfirmDelete(null);
        setStatus(t("photoDeletedOk"));
        focusLater(next ? `[data-photo="${next.id}"][data-act="delete"]` : "#none");
      } else {
        const position = dto.photos.findIndex((p) => p.id === photoId) + 1;
        setStatus(
          t("photoMovedOk", { position: num(position), total: num(dto.photos.length) }),
        );
        // Keep focus on the same arrow; at the start or end, on the other one.
        const other = kind === "up" ? "down" : "up";
        const atEdge = kind === "up" ? position === 1 : position === dto.photos.length;
        focusLater(`[data-photo="${photoId}"][data-act="${atEdge ? other : kind}"]`);
      }
    } catch (e) {
      setError(describe(e));
    } finally {
      setPending(null);
      setBusy(false);
    }
  }

  const sectionTitle = (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4">
      <h2 id={`${uid}-title`} className="font-medium">
        {t("photosTitle")}
      </h2>
      {article && (
        <p className="text-sm text-ink/70">
          <span className="sr-only">{t("photosCountLabel")}: </span>
          {t("photosCount", { count: num(photos.length), max: num(NEWS_PHOTOS_MAX) })}
        </p>
      )}
    </div>
  );

  // New article: photos need a saved draft.
  if (!article) {
    return (
      <section aria-labelledby={`${uid}-title`} className="mt-8 border-t border-line pt-6">
        {sectionTitle}
        <p className="mt-3 text-sm text-ink/70">{t("photosSaveFirst")}</p>
      </section>
    );
  }

  const legacyCover = photos.length === 0 ? coverUrl(article.coverImageUrl) : null;

  return (
    <section aria-labelledby={`${uid}-title`} className="mt-8 border-t border-line pt-6">
      {sectionTitle}
      <p className="mt-1 text-sm text-ink/70">{t("photosCoverNote")}</p>
      {archived && (
        <p role="note" className="mt-3 text-sm text-ink/80">
          {t("photosArchived")}
        </p>
      )}

      {photos.length === 0 && !legacyCover && (
        <p className="mt-4 text-sm text-ink/70">{t("photosNone")}</p>
      )}
      {legacyCover && (
        <div className="mt-4 flex max-w-xl items-start gap-4">
          <div className="relative aspect-[4/3] w-40 shrink-0 overflow-hidden rounded-card bg-stone">
            <SiteImage src={smallImage(legacyCover)} alt={t("coverPreviewAlt")} fill sizes="10rem" className="object-cover" />
          </div>
          <p className="text-sm text-ink/80">{t("photosLegacyCover")}</p>
        </div>
      )}

      {photos.length > 0 && (
        <ol ref={gridRef} className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {photos.map((photo, i) => {
            const src = coverUrl(photo.url);
            const n = num(i + 1);
            const label = t("photoLabel", { n, total: num(photos.length) });
            const mine = pending?.photoId === photo.id;
            const confirming = confirmDelete === photo.id;
            return (
              <li
                key={photo.id}
                aria-label={label}
                className="flex flex-col gap-2 rounded-card border border-line bg-paper2 p-2"
              >
                <div className="relative aspect-[4/3] overflow-hidden rounded-control bg-stone">
                  {src && (
                    <SiteImage
                      src={smallImage(src)}
                      alt={label}
                      fill
                      sizes="(min-width: 1024px) 12rem, (min-width: 640px) 30vw, 45vw"
                      className="object-cover"
                    />
                  )}
                  {i === 0 && (
                    <span className="absolute start-2 top-2 rounded-control bg-pine px-2 py-0.5 text-sm font-semibold text-paper">
                      {t("photosCoverBadge")}
                    </span>
                  )}
                  <span
                    aria-hidden
                    className="absolute end-2 bottom-2 rounded-control bg-ink/70 px-2 text-sm text-paper"
                  >
                    {n}
                  </span>
                  {mine && (
                    <p
                      role="status"
                      className="absolute inset-0 grid place-items-center bg-paper/80 text-sm font-medium"
                    >
                      {pending?.kind === "delete" ? t("photoDeleting") : t("photoMoving")}
                    </p>
                  )}
                </div>

                {!archived && !confirming && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-photo={photo.id}
                      data-act="up"
                      aria-label={t("photoMoveEarlier")}
                      title={t("photoMoveEarlier")}
                      disabled={disabled || i === 0}
                      onClick={() => act(photo.id, "up")}
                      className={iconButton}
                    >
                      <span aria-hidden>↑</span>
                    </button>
                    <button
                      type="button"
                      data-photo={photo.id}
                      data-act="down"
                      aria-label={t("photoMoveLater")}
                      title={t("photoMoveLater")}
                      disabled={disabled || i === photos.length - 1}
                      onClick={() => act(photo.id, "down")}
                      className={iconButton}
                    >
                      <span aria-hidden>↓</span>
                    </button>
                    <button
                      type="button"
                      data-photo={photo.id}
                      data-act="delete"
                      disabled={disabled}
                      onClick={() => {
                        setConfirmDelete(photo.id);
                        setError(null);
                        setStatus(null);
                      }}
                      className={`${button} ms-auto border-alert-danger bg-paper px-3 text-sm text-alert-danger`}
                    >
                      {t("photoDelete")}
                    </button>
                  </div>
                )}

                {!archived && confirming && (
                  <div
                    ref={focusOnMount}
                    tabIndex={-1}
                    role="alertdialog"
                    aria-label={t("photoDelete")}
                    aria-describedby={`${uid}-del-${photo.id}`}
                    onKeyDown={(e) => {
                      if (e.key !== "Escape" || pending) return;
                      e.preventDefault();
                      e.stopPropagation();
                      setConfirmDelete(null);
                      focusLater(`[data-photo="${photo.id}"][data-act="delete"]`);
                    }}
                    className="rounded-control border border-alert-danger p-2 outline-none"
                  >
                    <p id={`${uid}-del-${photo.id}`} className="text-sm">
                      {i === 0 && photos.length > 1
                        ? t("photoDeleteConfirmCover")
                        : t("photoDeleteConfirm")}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => act(photo.id, "delete")}
                        disabled={disabled}
                        className={`${button} border-alert-danger bg-alert-danger px-3 text-sm text-paper`}
                      >
                        {mine ? t("photoDeleting") : t("photoDeleteYes")}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDelete(null);
                          focusLater(`[data-photo="${photo.id}"][data-act="delete"]`);
                        }}
                        disabled={busy}
                        className={`${button} border-ink/40 bg-paper px-3 text-sm`}
                      >
                        {t("cancel")}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {!archived && (
        <div className="mt-5 grid gap-3">
          <p id={`${uid}-hint`} className="text-sm text-ink/70">
            {free > 0 ? t("photosHint") : t("photosFull", { max: num(NEWS_PHOTOS_MAX) })}
          </p>
          <input
            ref={fileRef}
            type="file"
            accept={PHOTO_ACCEPT}
            multiple
            hidden
            tabIndex={-1}
            data-testid="news-photos-input"
            onChange={(e) => void addFiles(Array.from(e.target.files ?? []))}
          />
          <div className="flex flex-wrap items-center gap-3">
            <button
              ref={addBtnRef}
              type="button"
              disabled={disabled || free <= 0}
              aria-describedby={`${uid}-hint`}
              onClick={() => fileRef.current?.click()}
              className={`${button} border-pine bg-paper text-pine`}
            >
              {t("photosAdd")}
            </button>
            {running && (
              <button
                type="button"
                onClick={cancelQueue}
                className={`${button} border-ink/40 bg-paper`}
              >
                {t("photosCancelQueue")}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Progress and results: announced politely, never stealing focus. */}
      <div role="status" aria-live="polite" className="mt-3 empty:hidden">
        {running && (
          <p className="font-medium">
            {waitLeft !== null ? (
              <>
                {t("photosWaiting")}{" "}
                <span aria-hidden className="text-sm font-normal text-ink/70">
                  ({t("photosWaitSeconds", { n: num(waitLeft) })})
                </span>
              </>
            ) : (
              <>
                {t("photosUploading")}{" "}
                <span dir={locale === "ar" ? "rtl" : "ltr"}>
                  {t("photosProgress", { current: num(current), total: num(queue.length) })}
                </span>
              </>
            )}
          </p>
        )}
        {!running && status && <p className="font-medium text-pine">{status}</p>}
        {skipped > 0 && (
          <p className="text-sm text-alert-warn">
            {t("photosSkipped", { count: skipped, n: num(skipped), max: num(NEWS_PHOTOS_MAX) })}
          </p>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-3 border-s-4 border-alert-danger bg-stone px-4 py-3 text-alert-danger">
          <span className="sr-only">{t("errorTitle")}: </span>
          {error}
        </p>
      )}

      {queue.length > 0 && (
        <ul className="mt-3 grid gap-1 text-sm" aria-label={t("photosQueueLabel")}>
          {queue.map((item) => (
            <li key={item.key} className="flex flex-wrap gap-x-2">
              <bdi className="font-mono">{item.name}</bdi>
              <span
                className={
                  item.state === "failed"
                    ? "font-medium text-alert-danger"
                    : item.state === "done"
                      ? "text-pine"
                      : "text-ink/70"
                }
              >
                {t(`photoState.${item.state}`)}
                {item.error ? `: ${item.error}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
