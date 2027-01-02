"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { PictureKind } from "@/features/media/size";
import type { UploadResponse } from "@/features/media/types";
import { tryTranslate, type MessageKey } from "@/lib/i18n";
import { useT } from "@/components/i18n/locale-provider";
import { buttonClass } from "@/components/ui/button";
import { PlusIcon } from "@/components/ui/icons";
import { takenAtOfFile } from "@/features/media/exif";
import { shrinkPicture } from "./resize";

type Status = "queued" | "resizing" | "uploading" | "done" | "failed";
type Item = { id: number; name: string; status: Status; error?: string };

const ADDRESS: Record<PictureKind, string> = { photo: "/api/media", ticket: "/api/tickets" };
/** Tickets go one after the other, so that they stay in the order in which they were picked. Photos have a time of their own. */
const AT_ONCE: Record<PictureKind, number> = { photo: 2, ticket: 1 };
/** Trying the same file again cannot fix these. */
const NOT_RETRYABLE = new Set(["errors.unsupportedImage", "errors.fileTooLarge", "errors.ticketsFull"]);

function errorKeyForStatus(status: number): string {
  if (status === 413) return "errors.fileTooLarge";
  if (status === 415) return "errors.unsupportedImage";
  if (status === 429) return "errors.tooManyRequests";
  return "errors.uploadFailed";
}

async function upload(address: string, blob: Blob, fields: Record<string, string>): Promise<{ ok: true } | { ok: false; error: string }> {
  const body = new FormData();
  body.append("file", blob, "photo.jpg"); // generic name: original file names never leave the phone
  for (const [name, value] of Object.entries(fields)) body.append(name, value);
  try {
    const res = await fetch(address, { method: "POST", body });
    let json: UploadResponse | null = null;
    try {
      json = (await res.json()) as UploadResponse;
    } catch {
      // non-JSON body (e.g. a platform-level 413)
    }
    if (json && json.ok) return { ok: true };
    if (json && !json.ok && json.error) return { ok: false, error: json.error };
    return { ok: false, error: errorKeyForStatus(res.status) };
  } catch {
    return { ok: false, error: "errors.uploadFailed" };
  }
}

/** Multi-select picker: shrinks every picture in the browser, then uploads it, showing per-file progress.
 *  Refreshes the page when a batch finishes. */
export function Uploader({
  kind,
  fields,
  label,
  hint,
  added,
  unusable = "errors.unsupportedImage",
  isFull = false,
  about,
}: {
  kind: PictureKind;
  /** What goes with each picture: where it belongs. */
  fields: Record<string, string>;
  label: string;
  hint?: string;
  /** "3 photos added" */
  added: (count: number) => string;
  /** What to say about a file that is no picture. */
  unusable?: MessageKey;
  /** No room for more. What has become of the last ones is still there to read. */
  isFull?: boolean;
  /** One of several on the page: what this one is for. It is then a quiet button. */
  about?: string;
}) {
  const t = useT();
  const router = useRouter();
  const files = useRef(new Map<number, File>());
  const nextId = useRef(1);
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const patch = useCallback((id: number, change: Partial<Item>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...change } : it)));
  }, []);

  const processOne = useCallback(
    async (id: number) => {
      const file = files.current.get(id);
      if (!file) return;
      patch(id, { status: "resizing", error: undefined });
      // From the file as it is: the smaller photo no longer has the date.
      const takenAt = kind === "photo" && (await takenAtOfFile(file));
      const shrunk = await shrinkPicture(file, kind);
      if (!shrunk.ok) {
        patch(id, { status: "failed", error: shrunk.error });
        return;
      }
      patch(id, { status: "uploading" });
      const result = await upload(ADDRESS[kind], shrunk.blob, { ...fields, ...(takenAt && { takenAt }) });
      if (result.ok) {
        files.current.delete(id);
        patch(id, { status: "done" });
      } else {
        patch(id, { status: "failed", error: result.error });
      }
    },
    [patch, kind, fields],
  );

  const run = useCallback(
    async (ids: number[]) => {
      setBusy(true);
      const queue = [...ids];
      let succeeded = 0;
      const worker = async () => {
        for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
          await processOne(id);
          if (!files.current.has(id)) succeeded += 1;
        }
      };
      await Promise.all(Array.from({ length: Math.min(AT_ONCE[kind], ids.length) }, worker));
      setBusy(false);
      if (succeeded > 0) router.refresh();
    },
    [processOne, router, kind],
  );

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = ""; // allow picking the same photo again
    if (picked.length === 0) return;
    const fresh: Item[] = picked.map((f) => {
      const id = nextId.current++;
      files.current.set(id, f);
      return { id, name: f.name, status: "queued" };
    });
    // Keep only unresolved rows from earlier batches; finished ones are summarised below.
    setItems((prev) => [...prev.filter((it) => it.status === "failed"), ...fresh]);
    void run(fresh.map((f) => f.id));
  };

  // On a slow phone photos can be picked before this code has loaded. React never hears of that, and
  // the photos would be lost without a word, so tell it now.
  useEffect(() => {
    if (input.current?.files?.length) input.current.dispatchEvent(new Event("change", { bubbles: true }));
  }, []);

  const retry = (id: number) => {
    patch(id, { status: "queued", error: undefined });
    void run([id]);
  };

  const dismiss = (id: number) => {
    files.current.delete(id);
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const total = items.length;
  const done = items.filter((i) => i.status === "done").length;
  const failed = items.filter((i) => i.status === "failed");
  const inFlight = items.filter((i) => i.status !== "done" && i.status !== "failed").length;

  let summary = "";
  if (busy && total > 0) summary = t("media.progress", { done, total });
  else if (done > 0 && inFlight === 0) summary = added(done);
  const reason = (error?: string) => tryTranslate(t, error === "errors.unsupportedImage" ? unusable : error);

  return (
    <div className="flex flex-col gap-3">
      {!isFull && (
        <label className={`pick cursor-pointer self-start ${about ? buttonClass("ghost", "-ml-2") : buttonClass("secondary")}`} aria-disabled={busy}>
          <PlusIcon className="h-5 w-5" />
          {label}
          <input
            ref={input}
            type="file"
            accept="image/*"
            multiple
            disabled={busy}
            onChange={onPick}
            aria-label={about && `${label}: ${about}`}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-progress"
          />
        </label>
      )}
      {hint && <p className="text-sm text-soft">{hint}</p>}

      <div role="status" aria-live="polite" className="text-[0.9375rem] font-medium">
        {summary}
      </div>

      {(inFlight > 0 || failed.length > 0) && (
        <ul className="flex flex-col gap-2">
          {items
            .filter((it) => it.status !== "done")
            .map((it) => (
              <li
                key={it.id}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-[var(--radius-control)] border border-rule bg-surface px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[0.9375rem]">{it.name}</p>
                  <p
                    className={`text-sm ${it.status === "failed" ? "font-medium text-danger" : "text-soft"}`}
                    role={it.status === "failed" ? "alert" : undefined}
                  >
                    {it.status === "failed"
                      ? reason(it.error)
                      : it.status === "resizing"
                        ? t("media.status.resizing")
                        : it.status === "uploading"
                          ? t("media.status.uploading")
                          : t("media.status.queued")}
                  </p>
                </div>
                {it.status === "failed" && (
                  <div className="flex shrink-0 gap-1">
                    {!NOT_RETRYABLE.has(it.error ?? "") && (
                      <button type="button" className="btn btn-ghost !min-h-11" onClick={() => retry(it.id)} disabled={busy}>
                        {t("media.retry")}
                      </button>
                    )}
                    <button type="button" className="btn btn-ghost !min-h-11 !text-soft" onClick={() => dismiss(it.id)}>
                      {t("media.dismiss")}
                    </button>
                  </div>
                )}
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
