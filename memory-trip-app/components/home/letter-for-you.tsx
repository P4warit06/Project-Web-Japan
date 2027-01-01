import Link from "next/link";
import type { LetterHead } from "@/features/letters/types";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { formatLongDay } from "@/components/format";
import { OpenLetter } from "@/components/letter/open-letter";
import { Postmark } from "@/components/letter/postmark";
import type { SaveAction } from "@/components/ui/use-save";

type Props = { letter: LetterHead; t: TFunction; locale: Locale };

const about = ({ letter, locale }: Props) => ({ name: letter.other ?? "", day: formatLongDay(letter.day, locale) });

/** On its day, the letter itself. */
export function LetterForYou({ open, ...props }: Props & { open: SaveAction }) {
  const { letter, t, locale } = props;
  return (
    <section aria-labelledby="letter-for-you" className="flex flex-wrap items-center gap-x-5 gap-y-3 sm:gap-x-7">
      <Postmark letter={letter} locale={locale} className="h-24 w-24 sm:h-32 sm:w-32" />
      <div className="min-w-0 flex-[1_1_10rem]">
        <h2 id="letter-for-you" className="display text-[clamp(1.75rem,5vw,2.5rem)] [overflow-wrap:anywhere]">
          {t("letters.forYou")}
        </h2>
        <p className="mt-1 text-soft">{t("letters.forYou.from", about(props))}</p>
        <OpenLetter id={letter.id} action={open} />
      </div>
    </section>
  );
}

/** Before its day, one line: somebody has written, and when it opens. */
export function LetterWaits(props: Props) {
  return (
    <p>
      <Link href="/letters" className="inline-flex min-h-11 items-center text-accent underline underline-offset-2">
        {props.t("letters.waits", about(props))}
      </Link>
    </p>
  );
}
