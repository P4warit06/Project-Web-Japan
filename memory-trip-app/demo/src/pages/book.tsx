import { BOOK_HEARTS } from "@/components/book/book-frame";
import { TripBookPage } from "@/components/book/trip-book";
import { readHearts } from "@/components/media/heart-choice";
import { getTripBook } from "../data";
import { useLocation } from "../router";
import { NotFound, useTitle, useView } from "../view";

export function BookPage({ tripId }: { tripId: string }) {
  const { t, locale, s } = useView();
  const hearts = readHearts(BOOK_HEARTS, useLocation().query.get("hearts"));
  const book = getTripBook(s, tripId, hearts);
  useTitle(book?.title);
  return book ? <TripBookPage book={book} hearts={hearts} t={t} locale={locale} /> : <NotFound />;
}
