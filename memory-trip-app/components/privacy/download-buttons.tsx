import { buttonClass } from "@/components/ui/button";
import type { TFunction } from "@/lib/i18n";

/** One button, or one per part for a large book. A normal form post, not a Server Action: the browser
 *  saves the ZIP while it arrives. */
export function DownloadButtons({ blocks, t }: { blocks: number[]; t: TFunction }) {
  const inParts = blocks.length > 1;
  return (
    <>
      {inParts && <p className="mt-2 max-w-[36rem] text-soft">{t("data.download.parts", { parts: blocks.length })}</p>}
      <form method="post" action="/api/export" className="mt-3 flex flex-wrap gap-3">
        {inParts ? (
          blocks.map((block, i) => (
            <button key={block} type="submit" formAction={`/api/export?block=${block}`} className={buttonClass("secondary")}>
              {t("data.download.part", { part: i + 1 })}
            </button>
          ))
        ) : (
          <button type="submit" className={buttonClass("secondary")}>
            {t("data.download.button")}
          </button>
        )}
      </form>
    </>
  );
}
