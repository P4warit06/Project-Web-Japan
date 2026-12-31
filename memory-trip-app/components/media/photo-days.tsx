import { byDay } from "@/features/media/taken-at";
import type { MediaDTO } from "@/features/media/types";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { formatDay } from "@/components/format";
import { PhotoGrid } from "./photo";

/** Photos under the day on which they were taken. */
export function PhotoDays({
  items,
  t,
  locale,
  level,
  atTop = false,
  ...grid
}: {
  items: (MediaDTO & { tripTitle?: string })[];
  t: TFunction;
  locale: Locale;
  /** Of the headings, so that they fit under the one above them. */
  level: 2 | 3;
  altTitle?: string;
  coverThumbUrl?: string | null;
  atTop?: boolean;
}) {
  const Heading = `h${level}` as const;
  const days = byDay(items);
  const before = days.map((_, i) => days.slice(0, i).reduce((n, { photos }) => n + photos.length, 0));
  return (
    <div className="flex flex-col gap-6">
      {days.map(({ day, photos }, i) => (
        <section key={day ?? "none"}>
          <Heading className="mb-2 text-[0.9375rem] font-semibold text-soft">{day ? formatDay(day, locale, true) : t("media.noDay")}</Heading>
          <PhotoGrid items={photos} t={t} from={before[i]} atTop={atTop} {...grid} />
        </section>
      ))}
    </div>
  );
}
