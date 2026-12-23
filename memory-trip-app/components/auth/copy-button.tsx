"use client";

import { useEffect, useState } from "react";
import { buttonClass } from "@/components/ui/button";
import { useT } from "@/components/i18n/locale-provider";

const SAY_COPIED_MS = 3_000;

/** Copies `text`. If the browser refuses, it says how to do it by hand. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const t = useT();
  const [result, setResult] = useState<"copied" | "failed">();
  const copy = () => navigator.clipboard.writeText(text).then(() => setResult("copied"), () => setResult("failed"));

  // Only for a moment: soon something else may be on the clipboard, for example the text of the next button.
  useEffect(() => {
    if (result !== "copied") return;
    const timer = setTimeout(() => setResult(undefined), SAY_COPIED_MS);
    return () => clearTimeout(timer);
  }, [result]);

  return (
    <>
      <button type="button" onClick={copy} className={buttonClass("secondary")}>
        {result === "copied" ? t("invite.copied") : label}
      </button>
      {result === "failed" && <p className="mt-2 text-danger">{t("invite.copyFailed")}</p>}
    </>
  );
}
