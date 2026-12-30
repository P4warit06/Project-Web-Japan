import { TripBookPage } from "@/components/book/trip-book";
import { getTripBook } from "../data";
import { NotFound, useTitle, useView } from "../view";

export function BookPage({ tripId }: { tripId: string }) {
  const { t, locale, s } = useView();
  const book = getTripBook(s, tripId);
  useTitle(book?.title);
  return book ? <TripBookPage book={book} t={t} locale={locale} /> : <NotFound />;
}
