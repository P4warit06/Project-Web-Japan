import Link from "next/link";
import { tripSpan } from "@/features/plan/days";
import type { YearDTO, YearStop } from "@/features/years/types";
import { yearHref } from "@/features/years/urls";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { countLabel, formatDays, formatMonthName, lineStyle } from "@/components/format";
import { PhotoGrid } from "@/components/media/photo";
import { tidyHref } from "@/components/media/tidy-view";
import { BackLink } from "@/components/ui/back-link";
import { LinkButton } from "@/components/ui/button";
import { ChipLinks } from "@/components/ui/chip-links";
import { EmptyState } from "@/components/ui/empty-state";
import { YearLine } from "./year-line";

type Words = { t: TFunction; locale: Locale };

/** "8 memories, 41 photos": without what there is none of. */
function countsOf({ t, locale }: Words, counts: { memories: number; photos: number }): string[] {
  return (["memories", "photos"] as const).filter((what) => counts[what] > 0).map((what) => countLabel(t, locale, what, counts[what]));
}

/** "23 days away on 4 trips. You kept 31 memories and 412 photos." */
function inWords(words: Words, { trips, daysAway, ...kept }: YearDTO["counts"]): string {
  const { t, locale } = words;
  const onTrips = countLabel(t, locale, "trips", trips);
  const [a, b] = countsOf(words, kept);
  return [
    trips > 0 && (daysAway > 0 ? t("year.away", { days: countLabel(t, locale, "daysAway", daysAway), trips: onTrips }) : t("year.trips", { trips: onTrips })),
    a && t("year.kept", { what: b ? t("year.and", { a, b }) : a }),
  ].filter(Boolean).join(" ");
}

/** One year of the two, as a line on top and then month by month. No comparing who wrote more, and no counting of moods. */
export function YearView({ year: { year, until, counts, spans, months, noDates, undated }, years, t, locale }: { year: YearDTO; years: number[] } & Words) {
  const words = { t, locale };
  return (
    <div className="flex flex-col gap-10">
      <header>
        <BackLink href="/trips" label={t("nav.trips")} />
        <h1 className="mb-2 flex flex-wrap items-baseline gap-x-4">
          <span className="display text-[min(24vw,9rem)]">{year}</span>{" "}
          {until && <span className="voice text-xl text-soft">{t("year.soFar")}</span>}
        </h1>
        {months.length > 0 && (
          <>
            <YearLine year={year} spans={spans} until={until} locale={locale} />
            <p className="voice mt-5 text-xl leading-[1.7]">{inWords(words, counts)}</p>
            <LinkButton href={`${yearHref(year)}/book`} className="mt-5">
              {t("year.book.open", { year })}
            </LinkButton>
          </>
        )}
      </header>
      {years.some((other) => other !== year) && (
        <ChipLinks label={t("year.open")} links={years.map((other) => ({ href: yearHref(other), name: String(other), isCurrent: other === year }))} />
      )}
      {months.length === 0 && (
        <EmptyState title={t("year.empty.title", { year })} body={t("year.empty.body")} action={{ href: "/trips", label: t("nav.trips") }} />
      )}
      {months.map(({ month, daysAway, stops }) => (
        <section key={month} aria-labelledby={month}>
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4">
            <h2 id={month} className="display text-[clamp(1.75rem,5vw,2.5rem)]">
              {formatMonthName(month, locale)}
            </h2>
            {daysAway > 0 && <p className="text-[0.9375rem] text-soft">{countLabel(t, locale, "daysAway", daysAway)}</p>}
          </div>
          <ul className="flex flex-col gap-8">
            {stops.map((stop) => (
              <li key={stop.trip.id}>
                <TripInMonth stop={stop} {...words} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {undated.length + noDates.length > 0 && (
        <footer className="flex flex-col gap-4 border-t border-rule pt-6">
          <Uncounted
            text={t("year.undated")}
            links={undated.map(({ id, title, photos }) => ({ href: tidyHref(id, "undated"), name: `${title}, ${countLabel(t, locale, "photos", photos)}` }))}
          />
          <Uncounted text={t("year.noDates")} links={noDates.map(({ id, title }) => ({ href: `/trips/${id}/edit`, name: title }))} />
        </footer>
      )}
    </div>
  );
}

/** The line of the trip from its first to its last day in this month. Where it comes from the month before or goes on in
 *  the next one, there is no station. */
function TripInMonth({ stop: { trip, days, memories, photos }, t, locale }: { stop: YearStop } & Words) {
  const span = tripSpan(trip);
  const [began, goesOn] = days && span ? [span.first < days.first, span.last > days.last] : [false, false];
  const isLine = began || goesOn || (days !== null && days.first !== days.last);
  const kept = countsOf({ t, locale }, { memories: memories.total, photos: photos.total });
  return (
    <div className={`route ${isLine ? "" : "route-single"} ${began ? "route-began" : ""} ${goesOn ? "route-goes-on" : ""}`} style={lineStyle(trip.id)}>
      {!began && <span className="route-ring route-ring-start" aria-hidden="true" />}
      {isLine && !goesOn && <span className="route-ring route-ring-end" aria-hidden="true" />}
      {days && <p className="text-[0.9375rem] text-soft">{formatDays(days, locale)}</p>}
      <h3 className={`voice text-xl leading-[1.4] font-semibold [overflow-wrap:anywhere] ${days ? "" : "-mt-1.5"}`}>
        <Link href={`/trips/${trip.id}`} className="inline-flex min-h-11 items-center hover:underline">
          {trip.title}
        </Link>
      </h3>
      {memories.items.length > 0 && (
        <ul className="mb-2">
          {memories.items.map(({ id, title }) => (
            <li key={id}>
              <Link href={`/memories/${id}`} className="voice inline-flex min-h-11 items-center leading-[1.5] [overflow-wrap:anywhere] hover:underline">
                {title}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {photos.items.length > 0 && <PhotoGrid items={photos.items} t={t} most="[--most:3]" />}
      {kept.length > 0 && <p className="mt-2 text-[0.9375rem] text-soft">{kept.join(", ")}</p>}
    </div>
  );
}

/** What nobody can count, and where to put that right. */
function Uncounted({ text, links }: { text: string; links: { href: string; name: string }[] }) {
  return (
    links.length > 0 && (
      <div>
        <p className="text-soft">{text}</p>
        <ul>
          {links.map(({ href, name }) => (
            <li key={href}>
              <Link href={href} className="inline-flex min-h-11 items-center text-accent underline underline-offset-2">
                {name}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    )
  );
}
