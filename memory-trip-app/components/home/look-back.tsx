import Link from "next/link";
import type { LookBack } from "@/features/years/types";
import { yearHref } from "@/features/years/urls";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { YearLine } from "@/components/year/year-line";

/** Around New Year, the way to the year that ends. */
export function LookBackLink({ lookBack: { year, spans }, t, locale }: { lookBack: LookBack; t: TFunction; locale: Locale }) {
  return (
    <div>
      <YearLine year={year} spans={spans} locale={locale} />
      <Link href={yearHref(year)} className="mt-1 inline-flex min-h-11 items-center text-accent underline underline-offset-2">
        {t("year.lookBack", { year })}
      </Link>
    </div>
  );
}
