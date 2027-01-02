import type { BookDay, BookMemory, PhotoRow, TripBook } from "@/features/book/types";
import { isEmptyBook } from "@/features/book/layout";
import type { Hearts } from "@/features/media/types";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { countLabel, formatClock, formatDate, formatDay, lineStyle } from "@/components/format";
import { HeartChoice, NoHearts } from "@/components/media/heart-choice";
import { SideName } from "@/components/memory/side-parts";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { PrintBook } from "./print-book";
import "./book.css";

const BOOK_ID = "book";

/** Which photos the book can take instead of all of them. */
export const BOOK_HEARTS = ["any", "both"] as const satisfies Hearts[];

type Words = { t: TFunction; locale: Locale };

/** On the page a preview, on paper the book. Its one idea: the line of the trip starts on the cover at the first day,
 *  runs through every page, and ends on the last page at the last day. */
export function TripBookPage({ book, hearts, t, locale }: { book: TripBook; hearts?: Hearts } & Words) {
  const missing = (["memories", "photos"] as const).filter((what) => book.missing[what] > 0);
  const hrefOf = (choice?: Hearts) => `/trips/${book.id}/book${choice ? `?hearts=${choice}` : ""}`;
  return (
    <>
      <div className="print:hidden">
        <PageHeader title={t("book.title")} back={{ href: `/trips/${book.id}`, label: book.title }} />
        {(hearts || book.photoCount > 0) && (
          <div className="mb-6">
            <HeartChoice label={t("hearts.inBook")} choices={BOOK_HEARTS} current={hearts} alone={book.people.length < 2} hrefOf={hrefOf} t={t} />
          </div>
        )}
        {hearts && book.photoCount === 0 && (
          <div className="mb-6">
            <NoHearts hearts={hearts} allHref={hrefOf()} t={t} />
          </div>
        )}
        {isEmptyBook(book) ? (
          !hearts && (
            <EmptyState
              title={t("book.empty.title")}
              body={t("book.empty.body")}
              action={{ href: `/memories/new?trip=${encodeURIComponent(book.id)}`, label: t("memories.new") }}
            />
          )
        ) : (
          <div className="mb-8 flex flex-col gap-3">
            <p>{t("book.intro")}</p>
            {missing.length > 0 && (
              <p className="note">{t("book.missing", { list: missing.map((what) => countLabel(t, locale, what, book.missing[what])).join(", ") })}</p>
            )}
            <PrintBook bookId={BOOK_ID} />
            <p className="text-[0.9375rem] text-soft">{t("book.private")}</p>
          </div>
        )}
      </div>
      {!isEmptyBook(book) && <Book book={book} t={t} locale={locale} />}
    </>
  );
}

function Book({ book, t, locale }: { book: TripBook } & Words) {
  const last = book.endDate ?? book.startDate;
  return (
    <article id={BOOK_ID} className="book" style={lineStyle(book.id)}>
      <section className="book-cover">
        <div className="book-stop">
          {book.startDate && <p>{formatDate(book.startDate, locale)}</p>}
          <h2 className="voice book-name">{book.title}</h2>
        </div>
        {book.description && <p className="voice user-text book-about">{book.description}</p>}
        {/* A photo on the cover may be from a memory that somebody leaves out, so it can stay out as well. */}
        {book.cover && (
          <div data-part>
            <div className="book-body">
              <Photos rows={[book.cover]} title={book.title} t={t} />
            </div>
            <Keep title={t("book.cover")} showTitle t={t} />
          </div>
        )}
        <p className="voice book-people">{book.people.join(" & ")}</p>
      </section>

      <div className="book-line">
        {book.days.map((day) => (
          <Day key={day.day} day={day} hasDates={book.startDate !== null} t={t} locale={locale} />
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
    </article>
  );
}

function Day({ day, hasDates, t, locale }: { day: BookDay; hasDates: boolean } & Words) {
  return (
    <section className="book-day">
      <h3 className="book-stop book-heading">
        {/* The cover says which year it is, if the trip has dates. */}
        {formatDay(day.day, locale, !hasDates || day.number === null)}
        {day.number !== null && <span className="book-number">{t("book.day", { n: day.number })}</span>}
      </h3>
      {day.memories.map((memory) => (
        <Memory key={memory.id} memory={memory} t={t} />
      ))}
      {day.photos.length > 0 && (
        <section data-part className="book-memory">
          <Keep title={t("book.dayPhotos")} showTitle t={t} />
          <div className="book-body">
            <Photos rows={day.photos} title={formatDay(day.day, locale, true)} t={t} />
          </div>
        </section>
      )}
    </section>
  );
}

function Memory({ memory, t }: { memory: BookMemory; t: TFunction }) {
  const time = new Date(memory.happenedAt);
  return (
    <section data-part className="book-memory">
      <div className="book-head">
        <h4 className="voice book-title">{memory.title}</h4>
        <time dateTime={memory.happenedAt} className="text-soft">
          {formatClock(time.getUTCHours() * 60 + time.getUTCMinutes())}
        </time>
        <Keep title={memory.title} t={t} />
      </div>
      <div className="book-body">
        {memory.author && memory.sides.length > 0 && <p className="book-voice">{memory.author.name}</p>}
        <p className="voice user-text">{memory.content}</p>
        {memory.sides.map((side) => (
          <section key={side.userId} data-side-part className="book-side">
            <div className="book-head">
              <h5 className="book-voice">
                <SideName side={side} t={t} />
              </h5>
              <Keep title={`${memory.title}, ${side.name}`} side t={t} />
            </div>
            {side.content && <p className="voice user-text book-side-text">{side.content}</p>}
          </section>
        ))}
        <Photos rows={memory.rows} title={memory.title} t={t} />
      </div>
    </section>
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

/** Unticked, the part around it stays out of the book. The styles do that (book.css), so it works without JavaScript. */
function Keep({ title, showTitle = false, side = false, t }: { title: string; showTitle?: boolean; side?: boolean; t: TFunction }) {
  const mark = side ? { "data-keep-side": true } : { "data-keep": true };
  return (
    <label className="book-keep">
      <input type="checkbox" defaultChecked {...mark} className="h-5 w-5 accent-[var(--ink)]" />
      {showTitle ? (
        title
      ) : (
        <span>
          {t("book.keep")}
          <span className="sr-only">: {title}</span>
        </span>
      )}
    </label>
  );
}

/** The preview shows small files. PrintBook puts better ones in their place before the book is printed (print-photos.ts).
 *  They are made for their row: with other photos beside them they start again. */
function Photos({ rows, title, t }: { rows: PhotoRow[]; title: string; t: TFunction }) {
  const before = rows.map((_, i) => rows.slice(0, i).reduce((n, row) => n + row.photos.length, 0));
  return rows.map(({ photos, spare }, i) => (
    <div key={photos.map(({ id }) => id).join(" ")} className="book-row">
      {photos.map(({ id, thumbUrl, paperUrl, side, ratio }, j) => (
        <span key={id} className="book-photo" style={{ flexGrow: ratio, aspectRatio: ratio }}>
          {/* plain <img>: photos need the session cookie, see Photo in components/media/photo.tsx */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumbUrl} alt={t("media.alt", { title, n: before[i] + j + 1 })} loading="lazy" decoding="async" data-paper={paperUrl} data-side={side} />
        </span>
      ))}
      {spare > 0 && <span style={{ flexGrow: spare }} />}
    </div>
  ));
}
