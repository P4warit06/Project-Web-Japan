import Link from "next/link";
import { DATA_SECTION_ID, type BookState } from "@/features/privacy/types";
import type { TFunction } from "@/lib/i18n";

/** On top of the home page while the partner wants to delete the book: it needs an answer, and
 *  nobody looks into the settings by chance. The margin makes room for the dark band below, which
 *  moves up by the padding of the page. */
export function DeletionNotice({ book: { partnerName, deletionRequest }, t }: { book: BookState; t: TFunction }) {
  if (partnerName === null || !deletionRequest || deletionRequest.mine) return null;
  return (
    <p className="note mb-[calc(3rem+env(safe-area-inset-top))] lg:mb-[4.5rem]">
      {t("data.notice.body", { partner: partnerName })}{" "}
      <Link href={`/settings#${DATA_SECTION_ID}`} className="inline-flex min-h-11 items-center text-accent underline underline-offset-2">
        {t("data.notice.open")}
      </Link>
    </p>
  );
}
