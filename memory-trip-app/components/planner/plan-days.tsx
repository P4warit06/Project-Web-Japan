import Link from "next/link";
import { stopsOf, type Stop } from "@/features/bookings/days";
import type { BookingDTO } from "@/features/bookings/types";
import { bookingHref } from "@/features/bookings/urls";
import type { PlaceDTO } from "@/features/places/types";
import { arrangePlan, everyDay, tripSpan } from "@/features/plan/days";
import type { PlanItemDTO } from "@/features/plan/types";
import type { TripHead } from "@/features/trips/types";
import type { WishName } from "@/features/wishes/types";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { formatDay, lineStyle, stopLabel } from "@/components/format";
import { PlanBoard, type PlanActions, type PlanRow, type PlanSection } from "./plan-board";
import type { DayChoice } from "./plan-form";

const isStop = (line: Stop | PlanItemDTO): line is Stop => "booking" in line;

/** The plan of a trip. Everything with a date in it is written here and not in the browser: the server and a
 *  phone do not always write "Sat 3 Apr" the same way. */
export function PlanDays({
  trip,
  items,
  bookings,
  places,
  wishes,
  today,
  t,
  locale,
  actions,
  adding,
  editing,
}: {
  trip: TripHead;
  items: PlanItemDTO[];
  /** They stand among the lines, on their day. */
  bookings: BookingDTO[];
  places: PlaceDTO[];
  /** A line can also name one of these, which then becomes a place of this trip. */
  wishes: WishName[];
  /** "YYYY-MM-DD" where the reader is. */
  today: string;
  t: TFunction;
  locale: Locale;
  actions: PlanActions;
  /** From the address (?add=, ?edit=): how a form opens without JavaScript. */
  adding?: string;
  editing?: string;
}) {
  const span = tripSpan(trip);
  const isLong = everyDay(trip) === null;
  const plan = arrangePlan(trip, [...stopsOf(bookings), ...items], today);

  const toRow = (line: Stop | PlanItemDTO, date?: string): PlanRow => {
    if (!isStop(line)) return { ...line, date };
    const { booking, isEnd, startsAt } = line;
    return {
      key: isEnd ? `${booking.id}-end` : booking.id,
      title: booking.title,
      label: stopLabel(t, line),
      href: bookingHref(trip.id, booking.id),
      startsAt,
      date,
    };
  };
  const withDate = (line: Stop | PlanItemDTO) => toRow(line, formatDay(line.day!, locale, true));
  const days: PlanSection[] = plan.days.map(({ day, number, items }) => ({
    key: day,
    day,
    label: t("plan.day", { n: number, date: formatDay(day, locale, isLong) }),
    isToday: day === today,
    items: items.map((line) => toRow(line)),
  }));
  const ideas: PlanSection = { key: "ideas", day: null, label: t("plan.ideas"), items: plan.ideas.map((line) => toRow(line)) };
  // Above the days, so that you notice. A trip without dates has no days that a booking could stand on.
  const booked: PlanSection = {
    key: "booked",
    label: t(span ? "plan.booked" : "planner.bookings"),
    hint: span ? t("plan.booked.hint") : undefined,
    items: plan.outside.filter(isStop).map(withDate),
  };
  const outside: PlanSection = {
    key: "outside",
    label: t("plan.outside"),
    hint: t("plan.outside.hint"),
    items: plan.outside.filter((line) => !isStop(line)).map(withDate),
  };
  const dayChoice: DayChoice =
    isLong && span
      ? { min: span.first, max: span.last, words: `${formatDay(span.first, locale, true)} – ${formatDay(span.last, locale, true)}` }
      : days.map(({ key, label }) => ({ value: key, label }));

  const named = ({ id, name }: WishName) => ({ value: id, label: name });
  const fromWishes = wishes.length > 0 ? [{ label: t("wishes.from"), options: wishes.map(named) }] : [];

  return (
    <div style={lineStyle(trip.id)}>
      {!span && (
        <p className="note mb-6">
          {t("plan.noDates")}{" "}
          <Link
            href={`/trips/${trip.id}/edit`}
            className="inline-flex min-h-11 min-w-11 items-center text-accent underline underline-offset-2"
          >
            {t("plan.addDates")}
          </Link>
        </p>
      )}
      {isLong && <p className="note mb-6">{t("plan.longTrip")}</p>}
      {items.length > 0 && <p className="mb-6 text-[0.9375rem] text-soft">{t("plan.changeHint")}</p>}
      <PlanBoard
        tripId={trip.id}
        sections={[...[booked, outside].filter((section) => section.items.length > 0), ...days, ideas]}
        dayChoice={dayChoice}
        places={[...places.map(named), ...fromWishes]}
        actions={actions}
        adding={adding}
        editing={editing}
      />
    </div>
  );
}
