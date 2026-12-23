import { countLabel } from "@/components/format";
import { buttonClass } from "@/components/ui/button";
import { partsFor } from "@/features/privacy/export-data";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";

/** One button, or one per part for a large book. A normal form post, not a Server Action: the
 *  browser saves the ZIP while it arrives. */
export function Download({ photos, bytes, t, locale }: { photos: number; bytes: number; t: TFunction; locale: Locale }) {
  const parts = partsFor(photos);
  const size = new Intl.NumberFormat(locale).format(Math.max(1, Math.round(bytes / 1e6)));
  return (
    <div>
      <h3 className="font-semibold">{t("data.download.title")}</h3>
      <p className="max-w-[36rem] text-soft">
        {t("data.download.body", { photos: countLabel(t, locale, "photos", photos), size })}{" "}
        {parts > 1 && t("data.download.parts", { parts })}
      </p>
      <form method="post" action="/api/export" className="mt-3 flex flex-wrap gap-3">
        {Array.from({ length: parts }, (_, i) => (
          <button key={i} type="submit" formAction={`/api/export?part=${i + 1}`} className={buttonClass("secondary")}>
            {parts > 1 ? t("data.download.part", { part: i + 1 }) : t("data.download.button")}
          </button>
        ))}
      </form>
      <p className="mt-3 max-w-[36rem] text-sm text-soft">{t("data.download.browser")}</p>
    </div>
  );
}
