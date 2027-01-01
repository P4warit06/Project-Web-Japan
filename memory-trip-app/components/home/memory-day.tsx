import Link from "next/link";
import type { MemoryDay, PastMemory } from "@/features/dashboard/types";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { countLabel, filmDate, formatDate } from "@/components/format";
import { Photo } from "@/components/media/photo";

/** One memory of an earlier year, as a print with its film date and the words next to it. The first one gets
 *  the large print. With very large letters there is no room next to a print, so the words go below it. */
function PastMemoryItem({ memory, large, t, locale }: { memory: PastMemory; large: boolean; t: TFunction; locale: Locale }) {
  return (
    <li className={`relative flex gap-4 ${large ? "flex-col sm:flex-row sm:gap-6" : "flex-wrap"}`}>
      {memory.photo && (
        <div className={`print shrink-0 self-start ${large ? "print-lg w-full sm:w-[19rem]" : "w-[8.5rem]"}`}>
          <div className="print-frame aspect-[4/3]">
            <Photo media={memory.photo} alt={t("media.alt", { title: memory.title, n: 1 })} />
            <span className="imprint" aria-hidden="true">
              {filmDate(memory.happenedAt)}
            </span>
          </div>
        </div>
      )}
      <div className={`min-w-0 ${large ? "" : "flex-[1_1_8rem]"}`}>
        <p className="flex flex-wrap gap-x-2.5 text-[0.9375rem]">
          <span className="font-semibold">{countLabel(t, locale, "yearsAgo", memory.yearsAgo)}</span>
          <time dateTime={memory.happenedAt} className="text-soft">
            {formatDate(memory.happenedAt, locale)}
          </time>
        </p>
        <h3 className="voice text-lg leading-[1.4] font-semibold [overflow-wrap:anywhere]">
          <Link href={`/memories/${memory.id}`} className="after:absolute after:inset-0 after:content-['']">
            {memory.title}
          </Link>
        </h3>
        <p className={`voice user-text mt-1 ${large ? "line-clamp-4" : "line-clamp-2"}`} style={{ lineHeight: 1.85 }}>
          {memory.content}
        </p>
        <Link
          href={`/trips/${memory.tripId}`}
          className="relative z-10 inline-flex min-h-11 items-center text-[0.9375rem] leading-snug text-accent underline underline-offset-2"
        >
          {memory.tripTitle}
        </Link>
      </div>
    </li>
  );
}

export function MemoryDaySection({ day, t, locale }: { day: MemoryDay; t: TFunction; locale: Locale }) {
  return (
    <section aria-labelledby="memory-day">
      <h2 id="memory-day" className="mb-4 text-lg font-semibold">
        {t(day.onTheDay ? "days.onThisDay" : "days.aroundThisDay")}
      </h2>
      <ul className="flex flex-col gap-7">
        {day.memories.map((memory, i) => (
          <PastMemoryItem key={memory.id} memory={memory} large={i === 0} t={t} locale={locale} />
        ))}
      </ul>
    </section>
  );
}
