"use client";

import { useEffect, useRef, useState } from "react";
import { CopyButton } from "@/components/auth/copy-button";
import { useT } from "@/components/i18n/locale-provider";
import { buttonClass } from "@/components/ui/button";
import { preparePhotos } from "./print-photos";

type State =
  | { is: "ready" }
  | { is: "preparing"; done: number; total: number }
  | { is: "failed"; count: number }
  | { is: "noWindow" };

/** How long a browser may take to open its print window. */
const PATIENCE_MS = 2000;

/** Gets the photos of the book (the element with this id) ready for paper, then opens the print window. */
export function PrintBook({ bookId }: { bookId: string }) {
  const t = useT();
  const [state, setState] = useState<State>({ is: "ready" });
  const urls = useRef<string[]>([]);
  const page = useRef<AbortController>(undefined);
  const timer = useRef<number>(undefined);

  useEffect(() => {
    const controller = (page.current = new AbortController());
    const made = urls.current;
    const opened = () => {
      clearTimeout(timer.current);
      setState((s) => (s.is === "noWindow" ? { is: "ready" } : s));
    };
    addEventListener("beforeprint", opened, { signal: controller.signal });
    return () => {
      controller.abort();
      clearTimeout(timer.current);
      made.splice(0).forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const openWindow = () => {
    setState({ is: "ready" });
    // Browsers inside other apps, such as the one of LINE, may do nothing and not say so.
    timer.current = window.setTimeout(setState, PATIENCE_MS, { is: "noWindow" });
    window.print?.();
  };

  const print = async () => {
    if (state.is === "preparing") return;
    const { signal } = page.current!;
    const result = await preparePhotos(
      document.getElementById(bookId)!,
      (done, total) => !signal.aborted && setState({ is: "preparing", done, total }),
      signal,
    );
    urls.current.push(...result.urls);
    if (signal.aborted) result.urls.forEach((url) => URL.revokeObjectURL(url));
    else if (result.failed > 0) setState({ is: "failed", count: result.failed });
    else openWindow();
  };

  return (
    <div>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={print} aria-disabled={state.is === "preparing"} className={buttonClass()}>
          {state.is === "failed" ? t("book.retry") : t("book.print")}
        </button>
        {state.is === "failed" && (
          <button type="button" onClick={openWindow} className={buttonClass("secondary")}>
            {t("book.printAnyway")}
          </button>
        )}
      </div>
      {state.is === "preparing" && (
        <label className="mt-3 flex flex-col gap-1">
          {t("book.preparing", { done: state.done, total: state.total })}
          <progress value={state.done} max={state.total} className="h-2 w-full max-w-80 accent-[var(--ink)]" />
        </label>
      )}
      <div role="status" className="not-empty:mt-3">
        {state.is === "failed" && <p className="text-danger">{t("book.failed", { count: state.count })}</p>}
        {state.is === "noWindow" && (
          <>
            <p>{t("book.noWindow")}</p>
            <p className="my-2 break-all">{location.href}</p>
            <CopyButton text={location.href} label={t("invite.copyLink")} />
          </>
        )}
      </div>
    </div>
  );
}
