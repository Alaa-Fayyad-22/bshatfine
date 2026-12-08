"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { SiteImage, smallImage } from "@/components/SiteImage";
import {
  addSpringPhoto,
  AdminApiError,
  coverUrl,
  isPayloadTooLarge,
  moveSpringPhoto,
  removeSpringPhoto,
  SPRING_PHOTOS_MAX,
  type AdminSpringDto,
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

const focusOnMount = (el: HTMLElement | null) => el?.focus();

const button =
  "inline-flex min-h-11 items-center justify-center rounded-control border px-4 font-semibold disabled:cursor-not-allowed disabled:opacity-50";
const iconButton =
  "inline-flex size-11 items-center justify-center rounded-control border border-ink/40 bg-paper text-lg font-semibold disabled:cursor-not-allowed disabled:opacity-40";

// The photos of a spring, the same way as the news photos (NewsPhotos): added
// one at a time from a queue (a 429 waits for its Retry-After), moved one place
// at a time, deleted after an in-place confirmation. At most SPRING_PHOTOS_MAX.
// Every answer is the whole spring: `onChange` hands it to the dialog, which
// adopts its new version.
export function SpringPhotos({
  spring,
  locked,
  onChange,
  onBusyChange,
}: {
  // null: a new spring that has not been saved yet.
  spring: AdminSpringDto | null;
  // Another action of the dialog is running.
  locked: boolean;
  onChange: (dto: AdminSpringDto) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const t = useTranslations("Admin.discover");
  const tf = useTranslations("Admin.form");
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
  // The latest spring, for the upload loop (it outlives several renders).
  const springRef = useRef(spring);
  useEffect(() => {
    springRef.current = spring;
  }, [spring]);
  // Stop the queue if the dialog goes away.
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

  const photos = spring?.photos ?? [];
  const busy = running || pending !== null;
  const disabled = locked || busy;
  const free = SPRING_PHOTOS_MAX - photos.length;

  function describe(e: unknown): string {
    if (isPayloadTooLarge(e)) return tf("photoUploadTooLarge");
    if (e instanceof AdminApiError) {
      if (e.status === 404) return t("photosNotFound");
      if (e.status === 429) return tf("photosRateLimited");
      return e.detail ?? tf("apiError", { status: num(e.status) });
    }
    return tf("networkError");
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
    const target = springRef.current;
    if (!target || picked.length === 0) return;

    // Never more than the free places: the rest is reported, not sent.
    const room = Math.max(0, SPRING_PHOTOS_MAX - target.photos.length);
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
    onBusyChange(true);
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
          update(item.key, { state: "failed", error: tf(PHOTO_ERROR_KEYS[prepared.reason]) });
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
            const dto = await addSpringPhoto(target.id, prepared.file);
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
            // The spring is gone, or the session ended: the next files would fail the same way.
            if (e instanceof AdminApiError && [401, 403, 404].includes(e.status)) stopAll = true;
            break;
          }
        }
      }
    } finally {
      setRunning(false);
      onBusyChange(false);
      setWaitLeft(null);
      setStatus(
        cancelRef.current
          ? tf("photosQueueCancelled", { count: added, n: num(added) })
          : tf("photosQueueDone", { count: added, n: num(added) }),
      );
    }
  }

  function cancelQueue() {
    cancelRef.current = true;
    wakeRef.current?.();
  }

  async function act(photoId: string, kind: "up" | "down" | "delete") {
    const target = springRef.current;
    if (!target) return;
    setPending({ photoId, kind });
    onBusyChange(true);
    setError(null);
    setStatus(null);
    try {
      const dto =
        kind === "delete"
          ? await removeSpringPhoto(target.id, photoId)
          : await moveSpringPhoto(target.id, photoId, kind);
      onChange(dto);
      if (kind === "delete") {
        const index = target.photos.findIndex((p) => p.id === photoId);
        const next = dto.photos[Math.min(index, dto.photos.length - 1)];
        setConfirmDelete(null);
        setStatus(tf("photoDeletedOk"));
        focusLater(next ? `[data-photo="${next.id}"][data-act="delete"]` : "#none");
      } else {
        const position = dto.photos.findIndex((p) => p.id === photoId) + 1;
        setStatus(tf("photoMovedOk", { position: num(position), total: num(dto.photos.length) }));
        // Keep focus on the same arrow; at the start or end, on the other one.
        const other = kind === "up" ? "down" : "up";
        const atEdge = kind === "up" ? position === 1 : position === dto.photos.length;
        focusLater(`[data-photo="${photoId}"][data-act="${atEdge ? other : kind}"]`);
      }
    } catch (e) {
      setError(describe(e));
    } finally {
      setPending(null);
      onBusyChange(false);
    }
  }

  const sectionTitle = (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4">
      <h3 id={`${uid}-title`} className="font-medium">
        {tf("photosTitle")}
      </h3>
      {spring && (
        <p className="text-sm text-ink/70" data-testid="spring-photos-count">
          <span className="sr-only">{tf("photosCountLabel")}: </span>
          {tf("photosCount", { count: num(photos.length), max: num(SPRING_PHOTOS_MAX) })}
        </p>
      )}
    </div>
  );

  // New spring: photos need a saved spring.
  if (!spring) {
    return (
      <section aria-labelledby={`${uid}-title`} className="mt-6 border-t border-line pt-4">
        {sectionTitle}
        <p className="mt-3 text-sm text-ink/70">{t("photosAfterSave")}</p>
      </section>
    );
  }

  return (
    <section aria-labelledby={`${uid}-title`} className="mt-6 border-t border-line pt-4">
      {sectionTitle}

      {photos.length === 0 && <p className="mt-4 text-sm text-ink/70">{tf("photosNone")}</p>}

      {photos.length > 0 && (
        <ol ref={gridRef} className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
          {photos.map((photo, i) => {
            const src = coverUrl(photo.url);
            const n = num(i + 1);
            const label = tf("photoLabel", { n, total: num(photos.length) });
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
                      sizes="(min-width: 640px) 14rem, 45vw"
                      className="object-cover"
                    />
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
                      {pending?.kind === "delete" ? tf("photoDeleting") : tf("photoMoving")}
                    </p>
                  )}
                </div>

                {!confirming && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-photo={photo.id}
                      data-act="up"
                      aria-label={tf("photoMoveEarlier")}
                      title={tf("photoMoveEarlier")}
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
                      aria-label={tf("photoMoveLater")}
                      title={tf("photoMoveLater")}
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
                      {tf("photoDelete")}
                    </button>
                  </div>
                )}

                {confirming && (
                  <div
                    ref={focusOnMount}
                    tabIndex={-1}
                    role="alertdialog"
                    aria-label={tf("photoDelete")}
                    aria-describedby={`${uid}-del-${photo.id}`}
                    onKeyDown={(e) => {
                      if (e.key !== "Escape" || pending) return;
                      // Escape closes the inline confirmation, not the dialog around it.
                      e.preventDefault();
                      e.stopPropagation();
                      setConfirmDelete(null);
                      focusLater(`[data-photo="${photo.id}"][data-act="delete"]`);
                    }}
                    className="rounded-control border border-alert-danger p-2 outline-none"
                  >
                    <p id={`${uid}-del-${photo.id}`} className="text-sm">
                      {tf("photoDeleteConfirm")}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => act(photo.id, "delete")}
                        disabled={disabled}
                        className={`${button} border-alert-danger bg-alert-danger px-3 text-sm text-paper`}
                      >
                        {mine ? tf("photoDeleting") : tf("photoDeleteYes")}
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
                        {tf("cancel")}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      <div className="mt-5 grid gap-3">
        <p id={`${uid}-hint`} className="text-sm text-ink/70">
          {free > 0 ? tf("photosHint") : t("photosFull", { max: num(SPRING_PHOTOS_MAX) })}
        </p>
        <input
          ref={fileRef}
          type="file"
          accept={PHOTO_ACCEPT}
          multiple
          hidden
          tabIndex={-1}
          data-testid="spring-photos-input"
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
            {tf("photosAdd")}
          </button>
          {running && (
            <button type="button" onClick={cancelQueue} className={`${button} border-ink/40 bg-paper`}>
              {tf("photosCancelQueue")}
            </button>
          )}
        </div>
      </div>

      {/* Progress and results: announced politely, never stealing focus. */}
      <div role="status" aria-live="polite" className="mt-3 empty:hidden">
        {running && (
          <p className="font-medium">
            {waitLeft !== null ? (
              <>
                {tf("photosWaiting")}{" "}
                <span aria-hidden className="text-sm font-normal text-ink/70">
                  ({tf("photosWaitSeconds", { n: num(waitLeft) })})
                </span>
              </>
            ) : (
              <>
                {tf("photosUploading")}{" "}
                <span dir={locale === "ar" ? "rtl" : "ltr"}>
                  {tf("photosProgress", { current: num(current), total: num(queue.length) })}
                </span>
              </>
            )}
          </p>
        )}
        {!running && status && <p className="font-medium text-pine">{status}</p>}
        {skipped > 0 && (
          <p className="text-sm text-alert-warn">
            {t("photosSkipped", { count: skipped, n: num(skipped), max: num(SPRING_PHOTOS_MAX) })}
          </p>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-3 border-s-4 border-alert-danger bg-stone px-4 py-3 text-alert-danger">
          <span className="sr-only">{tf("errorTitle")}: </span>
          {error}
        </p>
      )}

      {queue.length > 0 && (
        <ul className="mt-3 grid gap-1 text-sm" aria-label={tf("photosQueueLabel")}>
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
                {tf(`photoState.${item.state}`)}
                {item.error ? `: ${item.error}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
