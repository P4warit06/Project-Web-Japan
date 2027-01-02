import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTripBook } from "@/features/book/service";
import { getTripHead } from "@/features/trips/service";
import { getT } from "@/lib/i18n/server";
import { BOOK_HEARTS } from "@/components/book/book-frame";
import { TripBookPage } from "@/components/book/trip-book";
import { readHearts } from "@/components/media/heart-choice";

type Props = { params: Promise<{ tripId: string }>; searchParams: Promise<{ hearts?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { tripId } = await params;
  const trip = await getTripHead(tripId);
  // Browsers suggest this as the name of the PDF file.
  return { title: trip && { absolute: trip.title } };
}

export default async function BookPage({ params, searchParams }: Props) {
  const [{ tripId }, query] = await Promise.all([params, searchParams]);
  const hearts = readHearts(BOOK_HEARTS, query.hearts);
  const [{ t, locale }, book] = await Promise.all([getT(), getTripBook(tripId, hearts)]);
  if (!book) notFound();
  return <TripBookPage book={book} hearts={hearts} t={t} locale={locale} />;
}
