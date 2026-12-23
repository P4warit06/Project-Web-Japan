import { CopyButton } from "@/components/auth/copy-button";
import { countLabel } from "@/components/format";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { DownloadButtons } from "./download-buttons";

export function Download({ photos, bytes, borders, address, t, locale }: {
  photos: number;
  bytes: number;
  /** Where the parts of a large book begin (features/privacy/export-parts.ts). */
  borders: number[];
  /** Of this page, to open it in a browser that can save files. */
  address: string;
  t: TFunction;
  locale: Locale;
}) {
  const size = new Intl.NumberFormat(locale).format(Math.max(1, Math.round(bytes / 1e6)));
  return (
    <div>
      <h3 className="font-semibold">{t("data.download.title")}</h3>
      <p className="max-w-[36rem] text-soft">{t("data.download.body", { photos: countLabel(t, locale, "photos", photos), size })}</p>
      <DownloadButtons borders={borders} />
      <p className="mt-5 max-w-[36rem] text-sm text-soft">{t("data.download.browser")}</p>
      <p className="my-2 break-all">{address}</p>
      <CopyButton text={address} label={t("invite.copyLink")} />
    </div>
  );
}
