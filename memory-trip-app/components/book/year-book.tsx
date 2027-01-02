import type { Hearts } from "@/features/media/types";
import { tripSpan } from "@/features/plan/days";
import { isEmptyYearBook } from "@/features/years/book";
import type { YearBook } from "@/features/years/types";
import { yearHref } from "@/features/years/urls";
import { formatDate, formatDays, lineStyle } from "@/components/format";
import { EmptyState } from "@/components/ui/empty-state";
import { BookFrame } from "./book-frame";
import { Cover, Day, Keep, type Words } from "./parts";
import { Station } from "./station";

export function YearBookPage({ book, hearts, t, locale }: { book: YearBook; hearts?: Hearts } & Words) {
  const { year } = book;
  return (
    <BookFrame
      title={t("year.book.title", { year })}
      back={{ href: yearHref(year), label: t("year.title", { year }) }}
      book={book}
      hearts={hearts}
      href={`${yearHref(year)}/book`}
      tooLarge={(list) => t("year.book.missing", { list })}
      empty={<EmptyState title={t("book.empty.title")} body={t("year.empty.body")} action={{ href: "/trips", label: t("nav.trips") }} />}
      t={t}
      locale={locale}
    >
      {isEmptyYearBook(book) ? null : <Book book={book} t={t} locale={locale} />}
    </BookFrame>
  );
}

type Trip = YearBook["trips"][number];

const partId = ({ id }: Trip) => `trip-${id}`;

/** More do not fit on the cover one below the other. */
const MOST_IN_A_COLUMN = 8;

/** Its dates, or without any the days of which the book has something. `began` and `goesOn`: not within this year, so its
 *  line has no end there. */
function daysOf({ days, ...trip }: Trip, year: number) {
  const span = tripSpan(trip) ?? (days.length > 0 ? { first: days[0].day, last: days[days.length - 1].day } : null);
  return { span, began: span !== null && span.first < `${year}-01-01`, goesOn: span !== null && span.last > `${year}-12-31` };
}

/** The year stands on the cover with a station for every trip. Then each trip has its own line, from its first day to its
 *  last one. */
function Book({ book: { year, people, trips }, t, locale }: { book: YearBook } & Words) {
  return (
    <>
      <section className="book-cover book-cover-year">
        <h2 className="display book-year">{year}</h2>
        <ol className={`book-stations ${trips.length > MOST_IN_A_COLUMN ? "book-stations-many" : ""}`}>
          {trips.map((trip) => {
            const { span, began, goesOn } = daysOf(trip, year);
            return (
              <Station key={trip.id} partId={partId(trip)} style={lineStyle(trip.id)} name={trip.title}>
                {span && <p>{formatDays(span, locale, began || goesOn)}</p>}
              </Station>
            );
          })}
        </ol>
        <p className="voice book-people">{people.join(" & ")}</p>
      </section>
      {trips.map((trip) => (
        <TripOfYear key={trip.id} trip={trip} year={year} t={t} locale={locale} />
      ))}
    </>
  );
}

function TripOfYear({ trip, year, t, locale }: { trip: Trip; year: number } & Words) {
  const { span, began, goesOn } = daysOf(trip, year);
  // Of a trip that has nothing but its name, the cover says enough: no page for it on paper.
  const isBare = trip.days.length === 0 && trip.cover === null && !trip.description;
  return (
    <section id={partId(trip)} data-trip-part className={`book-trip ${isBare ? "book-trip-bare" : ""}`} style={lineStyle(trip.id)}>
      <div className="book-line">
        <div className={began ? "" : "book-stop"}>
          {span && <p>{formatDays(span, locale, true)}</p>}
          <h3 className="voice book-name">{trip.title}</h3>
        </div>
        <Keep title={trip.title} of="trip" t={t} />
        <div className="book-trip-body">
          {(trip.description || trip.cover) && (
            <div className="book-trip-front">
              {trip.description && <p className="voice user-text book-about">{trip.description}</p>}
              {trip.cover && <Cover row={trip.cover} title={trip.title} t={t} />}
            </div>
          )}
          {trip.days.map((day) => (
            <Day key={day.day} day={day} level={4} withYear={false} t={t} locale={locale} />
          ))}
        </div>
      </div>
      {!goesOn && (
        <div className="book-end">
          <p className="book-stop">{span && span.first !== span.last && formatDate(span.last, locale)}</p>
        </div>
      )}
    </section>
  );
}
