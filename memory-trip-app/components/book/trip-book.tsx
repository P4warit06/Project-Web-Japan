import { isEmptyBook } from "@/features/book/layout";
import type { TripBook } from "@/features/book/types";
import type { Hearts } from "@/features/media/types";
import type { TFunction } from "@/lib/i18n";
import { formatDate, lineStyle } from "@/components/format";
import { EmptyState } from "@/components/ui/empty-state";
import { BookFrame } from "./book-frame";
import { Cover, Day, Keep, Photos, type Words } from "./parts";

export function TripBookPage({ book, hearts, t, locale }: { book: TripBook; hearts?: Hearts } & Words) {
  return (
    <BookFrame
      title={t("book.title")}
      back={{ href: `/trips/${book.id}`, label: book.title }}
      book={book}
      hearts={hearts}
      href={`/trips/${book.id}/book`}
      tooLarge={(list) => t("book.missing", { list })}
      empty={
        <EmptyState
          title={t("book.empty.title")}
          body={t("book.empty.body")}
          action={{ href: `/memories/new?trip=${encodeURIComponent(book.id)}`, label: t("memories.new") }}
        />
      }
      t={t}
      locale={locale}
    >
      {isEmptyBook(book) ? null : <Book book={book} t={t} locale={locale} />}
    </BookFrame>
  );
}

/** Its one idea: the line of the trip starts on the cover at the first day, runs through every page, and ends on the last
 *  page at the last day. */
function Book({ book, t, locale }: { book: TripBook } & Words) {
  const last = book.endDate ?? book.startDate;
  return (
    <div style={lineStyle(book.id)}>
      <section className="book-cover">
        <div className="book-stop">
          {book.startDate && <p>{formatDate(book.startDate, locale)}</p>}
          <h2 className="voice book-name">{book.title}</h2>
        </div>
        {book.description && <p className="voice user-text book-about">{book.description}</p>}
        {book.cover && <Cover row={book.cover} title={book.title} t={t} />}
        <p className="voice book-people">{book.people.join(" & ")}</p>
      </section>

      <div className="book-line">
        {book.days.map((day) => (
          // The cover says which year it is, if the trip has dates.
          <Day key={day.day} day={day} withYear={book.startDate === null || day.number === null} t={t} locale={locale} />
        ))}
        {book.places.length > 0 && (
          <Part title={t("trips.places")} t={t}>
            <ul className="book-places">
              {book.places.map((place) => (
                <li key={place.id}>
                  <p className="voice font-semibold">{place.name}</p>
                  {place.address && <p className="text-soft">{place.address}</p>}
                  {place.note && <p className="voice user-text">{place.note}</p>}
                </li>
              ))}
            </ul>
          </Part>
        )}
        {book.morePhotos.length > 0 && (
          <Part title={t("book.morePhotos")} t={t}>
            <Photos rows={book.morePhotos} title={book.title} t={t} />
          </Part>
        )}
      </div>

      <div className="book-end">
        <p className="book-stop">{last && formatDate(last, locale)}</p>
      </div>
    </div>
  );
}

function Part({ title, t, children }: { title: string; t: TFunction; children: React.ReactNode }) {
  return (
    <section data-part className="book-day">
      <div className="book-stop book-head">
        <h3 className="book-heading">{title}</h3>
        <Keep title={title} t={t} />
      </div>
      <div className="book-body">{children}</div>
    </section>
  );
}
