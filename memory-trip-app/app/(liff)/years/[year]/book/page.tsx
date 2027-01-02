import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getYearBook } from "@/features/years/service";
import { readYear } from "@/features/years/year";
import { getT } from "@/lib/i18n/server";
import { BOOK_HEARTS } from "@/components/book/book-frame";
import { YearBookPage } from "@/components/book/year-book";
import { readHearts } from "@/components/media/heart-choice";

type Props = { params: Promise<{ year: string }>; searchParams: Promise<{ hearts?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ t }, year] = await Promise.all([getT(), params.then((p) => readYear(p.year))]);
  // Browsers suggest this as the name of the PDF file.
  return year === null ? {} : { title: { absolute: t("year.book.file", { year }) } };
}

export default async function YearBookRoute({ params, searchParams }: Props) {
  const [{ year: text }, query] = await Promise.all([params, searchParams]);
  const year = readYear(text);
  if (year === null) notFound();
  const hearts = readHearts(BOOK_HEARTS, query.hearts);
  const [{ t, locale }, book] = await Promise.all([getT(), getYearBook(year, hearts)]);
  return <YearBookPage book={book} hearts={hearts} t={t} locale={locale} />;
}
