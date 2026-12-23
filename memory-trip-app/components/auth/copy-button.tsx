"use client";

import { useState } from "react";
import { buttonClass } from "@/components/ui/button";
import { useT } from "@/components/i18n/locale-provider";

/** Copies `text`. If the browser refuses, it says how to do it by hand. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const t = useT();
  const [result, setResult] = useState<"copied" | "failed">();
  const copy = () => navigator.clipboard.writeText(text).then(() => setResult("copied"), () => setResult("failed"));
  return (
    <>
      <button type="button" onClick={copy} className={buttonClass("secondary")}>
        {result === "copied" ? t("invite.copied") : label}
      </button>
      {result === "failed" && <p className="mt-2 text-danger">{t("invite.copyFailed")}</p>}
    </>
  );
}
