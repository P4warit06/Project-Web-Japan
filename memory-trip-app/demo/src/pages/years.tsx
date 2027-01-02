import { BOOK_HEARTS } from "@/components/book/book-frame";
import { YearBookPage } from "@/components/book/year-book";
import { readHearts } from "@/components/media/heart-choice";
import { YearView } from "@/components/year/year-view";
import { readYear } from "@/features/years/year";
import { getYear, getYearBook, listYears } from "../data";
import { useLocation } from "../router";
import { NotFound, today, useTitle, useView } from "../view";

export function YearPage({ year: text }: { year: string }) {
  const { t, locale, s } = useView();
  const year = readYear(text);
  useTitle(year === null ? undefined : t("year.title", { year }));
  if (year === null) return <NotFound />;
  return <YearView year={getYear(s, year, today())} years={listYears(s, today())} t={t} locale={locale} />;
}

export function YearBookRoute({ year: text }: { year: string }) {
  const { t, locale, s } = useView();
  const hearts = readHearts(BOOK_HEARTS, useLocation().query.get("hearts"));
  const year = readYear(text);
  useTitle(year === null ? undefined : t("year.book.file", { year }));
  if (year === null) return <NotFound />;
  return <YearBookPage book={getYearBook(s, year, today(), hearts)} hearts={hearts} t={t} locale={locale} />;
}
