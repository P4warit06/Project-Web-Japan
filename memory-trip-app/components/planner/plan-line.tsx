import Link from "next/link";
import type { PlanItemDTO } from "@/features/plan/types";
import type { TFunction } from "@/lib/i18n";
import { formatClock, mapsHref } from "@/components/format";
import { ExternalIcon, PlusIcon } from "@/components/ui/icons";

/** The plan is set like a timetable: the time, the line of the trip with its stops, and what happens there. Long words
 *  break, or with very large letters they would make the page wider than the screen. */
export const timetable =
  "grid grid-cols-[2.75rem_1.5rem_minmax(0,1fr)] gap-x-2.5 [overflow-wrap:anywhere] sm:grid-cols-[3.25rem_1.5rem_minmax(0,1fr)]";

/** The title is a link, and all of the stop can be tapped. */
const titleLink =
  "voice text-lg leading-[1.5] font-semibold group-hover:underline group-hover:underline-offset-4 after:absolute after:inset-0 after:content-['']";

/** One stop: when, and what. */
function StopRow({ startsAt, date, children }: { startsAt: number | null; date?: string; children: React.ReactNode }) {
  return (
    <div className={`${timetable} group relative min-h-11 py-2`}>
      <span className="pt-px text-right leading-[1.6] font-semibold whitespace-nowrap tabular-nums">
        {startsAt !== null && formatClock(startsAt)}
      </span>
      <span
        aria-hidden="true"
        className="relative mt-[0.375rem] h-4 w-4 justify-self-center rounded-full border-4 border-[var(--line)] bg-paper"
      />
      <div className="min-w-0">
        {date && <span className="block text-[0.9375rem] text-soft">{date}</span>}
        {children}
      </div>
    </div>
  );
}

/** Where a booking begins or ends. It is changed on the page with the bookings. All words arrive translated. */
export type BookedLine = {
  /** Of the booking, and for its end with something behind it: it can stand in the plan twice. */
  key: string;
  title: string;
  label: string;
  href: string;
  startsAt: number | null;
  date?: string;
};

export function BookedStop({ line: { title, label, href, startsAt, date } }: { line: BookedLine }) {
  return (
    <StopRow startsAt={startsAt} date={date}>
      <Link href={href} className={titleLink}>
        {title}
      </Link>
      <p className="text-[0.9375rem] text-soft">{label}</p>
    </StopRow>
  );
}

/** A line that the two of you have written. Its title opens it. */
export function PlanLine({
  item,
  t,
  onOpen,
}: {
  item: PlanItemDTO & { date?: string };
  t: TFunction;
  onOpen: React.MouseEventHandler;
}) {
  return (
    <StopRow startsAt={item.startsAt} date={item.date}>
      <a id={`line-${item.id}`} href={`?edit=${item.id}`} onClick={onOpen} className={titleLink}>
        {item.title}
      </a>
      {item.place && (
        <a
          href={mapsHref(item.place)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${item.place.name}, ${t("places.openMap")}`}
          className="relative z-10 -mb-1.5 flex min-h-11 w-fit items-center gap-1.5 text-[0.9375rem] leading-snug text-accent underline underline-offset-2"
        >
          {item.place.name}
          <ExternalIcon className="h-4 w-4 shrink-0" />
        </a>
      )}
      {item.note && <p className="user-text text-[0.9375rem] text-soft">{item.note}</p>}
    </StopRow>
  );
}

/** The next stop, which is not there yet. */
export function AddLink({
  id,
  section,
  sectionLabel,
  t,
  onOpen,
}: {
  id: string;
  section: string;
  sectionLabel: string;
  t: TFunction;
  onOpen: React.MouseEventHandler;
}) {
  return (
    <a
      id={id}
      href={`?add=${section}`}
      onClick={onOpen}
      aria-label={`${t("plan.add")}: ${sectionLabel}`}
      className={`${timetable} relative min-h-11 items-center text-accent`}
    >
      <span className="col-start-2 grid h-6 w-6 place-items-center rounded-full border-2 border-dashed border-[var(--line)] bg-paper">
        <PlusIcon className="h-3.5 w-3.5" />
      </span>
      <span className="w-fit underline underline-offset-2">{t("plan.add")}</span>
    </a>
  );
}
