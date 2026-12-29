import Link from "next/link";
import type { TripDays } from "@/features/dashboard/types";
import type { TFunction } from "@/lib/i18n";
import { lineStyle } from "@/components/format";

const MOST_CELLS = 40; // more do not fit on a phone

/** The trip's line, lying down, with one piece for each day: dots for the days still to come, solid for those
 *  of the trip that are here or behind you, and a station at the end. So the station comes a little closer
 *  every day. It says nothing that the words do not say. */
function DayLine({ trip }: { trip: TripDays }) {
  const now = trip.state === "now";
  const cells = Math.min(trip.days, MOST_CELLS);
  const solid = now ? Math.floor((trip.day * cells) / trip.days) : 0;
  return (
    <div aria-hidden="true" className="mb-4 flex items-center">
      {Array.from({ length: cells }, (_, i) => (
        <span key={i} className={`flex-1 ${now ? "max-w-12" : "max-w-3"}`}>
          <span className={`block bg-[var(--line)] ${i < solid ? "h-1.5" : `h-1 w-1 rounded-full ${now ? "mx-auto" : ""}`}`} />
        </span>
      ))}
      <span className="h-6 w-6 shrink-0 rounded-full border-[5px] border-[var(--line)]" />
    </div>
  );
}

function daysText(trip: TripDays, t: TFunction): string {
  if (trip.state === "ahead") return trip.days === 1 ? t("days.tomorrow") : t("days.until", { count: trip.days });
  return trip.days === 1 ? t("days.today") : t("days.dayOf", { day: trip.day, days: trip.days });
}

/** How far it is to the next trip, or which day of the trip it is. */
export function TripCountdown({ trip, t }: { trip: TripDays; t: TFunction }) {
  const href = `/trips/${trip.id}`;
  return (
    <section aria-labelledby="trip-days" style={lineStyle(trip.id)}>
      <DayLine trip={trip} />
      <h2 id="trip-days">
        <span className="display block text-[clamp(1.75rem,5vw,2.5rem)]">{daysText(trip, t)}</span>{" "}
        <Link href={href} className="voice inline-block py-1.5 text-2xl leading-[1.5] font-semibold [overflow-wrap:anywhere] hover:underline">
          {trip.title}
        </Link>
      </h2>
      {/* While travelling, straight to today and not to day 1. */}
      <Link href={`${href}/plan${trip.state === "now" ? "#today" : ""}`} className="inline-flex min-h-11 items-center text-accent underline underline-offset-2">
        {t(trip.state === "ahead" ? "planner.open" : "days.openPlan")}
      </Link>
    </section>
  );
}
