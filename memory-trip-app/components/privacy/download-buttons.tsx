"use client";

import { useState } from "react";
import { useT } from "@/components/i18n/locale-provider";
import { buttonClass } from "@/components/ui/button";
import { partQuery } from "@/features/privacy/export-parts";

/** One button, or one per part for a large book. A normal form post, not a Server Action: the browser
 *  saves the ZIP while it arrives. */
export function DownloadButtons({ borders }: { borders: number[] }) {
  const t = useT();
  // As they were when the page was opened, whatever is deleted meanwhile: only then do the parts that
  // are still to come fit to those already downloaded.
  const [fixed] = useState(borders);
  const parts = fixed.length + 1;
  return (
    <>
      {parts > 1 && <p className="mt-2 max-w-[36rem] text-soft">{t("data.download.parts", { parts })}</p>}
      <form method="post" action="/api/export" className="mt-3 flex flex-wrap gap-3">
        {Array.from({ length: parts }, (_, i) => (
          <button key={i} type="submit" formAction={`/api/export?${partQuery(fixed, i + 1)}`} className={buttonClass("secondary")}>
            {parts > 1 ? t("data.download.part", { part: i + 1 }) : t("data.download.button")}
          </button>
        ))}
      </form>
    </>
  );
}
