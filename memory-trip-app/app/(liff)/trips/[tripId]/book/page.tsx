import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTripBook } from "@/features/book/service";
import { getTripHead } from "@/features/trips/service";
import { getT } from "@/lib/i18n/server";
import { TripBookPage } from "@/components/book/trip-book";

type Props = { params: Promise<{ tripId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { tripId } = await params;
  const trip = await getTripHead(tripId);
  // Browsers suggest this as the name of the PDF file.
  return { title: trip && { absolute: trip.title } };
}

export default async function BookPage({ params }: Props) {
  const { tripId } = await params;
  const [{ t, locale }, book] = await Promise.all([getT(), getTripBook(tripId)]);
  if (!book) notFound();
  return <TripBookPage book={book} t={t} locale={locale} />;
}
