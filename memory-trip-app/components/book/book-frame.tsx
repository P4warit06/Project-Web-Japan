import type { TripBook } from "@/features/book/types";
import type { Hearts } from "@/features/media/types";
import { countLabel } from "@/components/format";
import { HeartChoice, NoHearts } from "@/components/media/heart-choice";
import { PageHeader } from "@/components/ui/page-header";
import type { Words } from "./parts";
import { PrintBook } from "./print-book";
import "./book.css";

const BOOK_ID = "book";

/** Which photos a book can take instead of all of them. */
export const BOOK_HEARTS = ["any", "both"] as const satisfies Hearts[];

/** The page of a book. On the screen what to do with it, and then the book itself as a preview. On paper only the book. */
export function BookFrame({
  title,
  back,
  book: { people, photoCount, missing },
  hearts,
  href,
  tooLarge,
  empty,
  t,
  locale,
  children,
}: {
  title: string;
  back: { href: string; label: string };
  book: Pick<TripBook, "people" | "photoCount" | "missing">;
  /** Only photos with these. */
  hearts?: Hearts;
  /** The address of this page. */
  href: string;
  /** Says what did not fit. */
  tooLarge: (list: string) => string;
  /** What stands here if there is nothing to print. */
  empty: React.ReactNode;
  /** Null: there is nothing to print. */
  children: React.ReactNode | null;
} & Words) {
  const hrefOf = (choice?: Hearts) => (choice ? `${href}?hearts=${choice}` : href);
  const leftOut = (["memories", "photos"] as const).filter((what) => missing[what] > 0);
  return (
    <>
      <div className="print:hidden">
        <PageHeader title={title} back={back} />
        {(hearts || photoCount > 0) && (
          <div className="mb-6">
            <HeartChoice label={t("hearts.inBook")} choices={BOOK_HEARTS} current={hearts} alone={people.length < 2} hrefOf={hrefOf} t={t} />
          </div>
        )}
        {hearts && photoCount === 0 && (
          <div className="mb-6">
            <NoHearts hearts={hearts} allHref={hrefOf()} t={t} />
          </div>
        )}
        {children === null ? (
          !hearts && empty
        ) : (
          <div className="mb-8 flex flex-col gap-3">
            <p>{t("book.intro")}</p>
            {leftOut.length > 0 && <p className="note">{tooLarge(leftOut.map((what) => countLabel(t, locale, what, missing[what])).join(", "))}</p>}
            <PrintBook bookId={BOOK_ID} />
            <p className="text-[0.9375rem] text-soft">{t("book.private")}</p>
          </div>
        )}
      </div>
      {children !== null && (
        <article id={BOOK_ID} className="book">
          {children}
        </article>
      )}
    </>
  );
}
