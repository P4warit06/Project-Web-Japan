import type { YearDTO } from "@/features/years/types";
import { addDays, dayNumber } from "@/features/plan/days";
import type { Locale } from "@/lib/i18n/config";
import { formatShortMonth, lineStyle } from "@/components/format";

/** A year as one line, with the colour of a trip on its days, and dots for what is still to come. It says nothing that
 *  the words beside it do not say. */
export function YearLine({ year, spans, until = null, locale }: Pick<YearDTO, "year" | "spans"> & Partial<Pick<YearDTO, "until">> & { locale: Locale }) {
  const firstDay = `${year}-01-01`;
  const length = dayNumber(firstDay, `${year}-12-31`);
  /** How much of the year lies before this day. */
  const before = (day: string) => `${((dayNumber(firstDay, day) - 1) / length) * 100}%`;
  return (
    <div aria-hidden="true" className="flex items-center gap-3 text-[0.9375rem] text-soft">
      {formatShortMonth(firstDay, locale)}
      <div className="year-line" style={until ? ({ "--until": before(addDays(until, 1)) } as React.CSSProperties) : undefined}>
        {spans.map(({ tripId, first, last }) => (
          <span
            key={tripId}
            style={{ ...lineStyle(tripId), "--from": before(first), width: `${(dayNumber(first, last) / length) * 100}%` } as React.CSSProperties}
          />
        ))}
      </div>
      {formatShortMonth(`${year}-12-01`, locale)}
    </div>
  );
}
