// What the book of a trip and the book of a year are made of.
import type { BookDay, BookMemory, PhotoRow } from "@/features/book/types";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { formatClock, formatDay } from "@/components/format";
import { SideName } from "@/components/memory/side-parts";

export type Words = { t: TFunction; locale: Locale };

/** Of the heading of a day. Those inside follow from it. */
type Level = 3 | 4;

export function Day({ day, level = 3, withYear, t, locale }: { day: BookDay; level?: Level; withYear: boolean } & Words) {
  const Heading = `h${level}` as "h3" | "h4";
  return (
    <section className="book-day">
      <Heading className="book-stop book-heading">
        {formatDay(day.day, locale, withYear)}
        {day.number !== null && <span className="book-number">{t("book.day", { n: day.number })}</span>}
      </Heading>
      {day.memories.map((memory) => (
        <Memory key={memory.id} memory={memory} level={level} t={t} />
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

function Memory({ memory, level, t }: { memory: BookMemory; level: Level; t: TFunction }) {
  const Title = `h${level + 1}` as "h4" | "h5";
  const Voice = `h${level + 2}` as "h5" | "h6";
  const time = new Date(memory.happenedAt);
  return (
    <section data-part className="book-memory">
      <div className="book-head">
        <Title className="voice book-title">{memory.title}</Title>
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
              <Voice className="book-voice">
                <SideName side={side} t={t} />
              </Voice>
              <Keep title={`${memory.title}, ${side.name}`} of="side" t={t} />
            </div>
            {side.content && <p className="voice user-text book-side-text">{side.content}</p>}
          </section>
        ))}
        <Photos rows={memory.rows} title={memory.title} t={t} />
      </div>
    </section>
  );
}

const MARKS = { part: { "data-keep": true }, side: { "data-keep-side": true }, trip: { "data-keep-trip": true } };

/** Unticked, the part around it stays out of the book. The styles do that (book.css), so it works without JavaScript. */
export function Keep({ title, showTitle = false, of = "part", t }: { title: string; showTitle?: boolean; of?: keyof typeof MARKS; t: TFunction }) {
  return (
    <label className="book-keep">
      <input type="checkbox" defaultChecked {...MARKS[of]} className="h-5 w-5 accent-[var(--ink)]" />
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

/** The photo that somebody chose for a trip. It may be from a memory that is left out, so it can stay out as well. */
export function Cover({ row, title, t }: { row: PhotoRow; title: string; t: TFunction }) {
  return (
    <div data-part>
      <div className="book-body">
        <Photos rows={[row]} title={title} t={t} />
      </div>
      <Keep title={t("book.cover")} showTitle t={t} />
    </div>
  );
}

/** The preview shows small files. PrintBook puts better ones in their place before the book is printed (print-photos.ts).
 *  They are made for their row: with other photos beside them they start again. */
export function Photos({ rows, title, t }: { rows: PhotoRow[]; title: string; t: TFunction }) {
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
