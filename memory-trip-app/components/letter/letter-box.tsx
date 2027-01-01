import Link from "next/link";
import type { LetterBox as Box, LetterHead } from "@/features/letters/types";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { letterDay, letterTitle } from "@/components/format";
import type { SaveAction } from "@/components/ui/use-save";
import { OpenLetter } from "./open-letter";
import { Postmark } from "./postmark";

type Shared = { t: TFunction; locale: Locale; open: SaveAction };

/** A letter that one may read is a link. One that waits for its day, or to be opened, is not: there is nothing to see. */
function LetterLine({ letter, t, locale, open }: Shared & { letter: LetterHead }) {
  const title = letterTitle(t, letter);
  const mayRead = letter.isMine || letter.isOpened;
  return (
    <li className="relative flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule py-4">
      <Postmark letter={letter} locale={locale} />
      <div className="min-w-0 flex-[1_1_10rem]">
        <h3 className="voice text-lg leading-[1.4] font-semibold [overflow-wrap:anywhere]">
          {mayRead ? (
            <Link href={`/letters/${letter.id}`} className="after:absolute after:inset-0 after:content-[''] hover:underline">
              {title}
            </Link>
          ) : (
            title
          )}
        </h3>
        <p className="text-[0.9375rem] text-soft">{letterDay(t, letter, locale)}</p>
        {letter.isReady && !mayRead && <OpenLetter id={letter.id} action={open} />}
      </div>
    </li>
  );
}

/** What waits for this person, what they have written, and what was opened. Only what there is. */
export function LetterBox({ box: { forMe, fromMe, opened }, ...shared }: Shared & { box: Box }) {
  const { t } = shared;
  const groups = [
    { id: "for-me", title: t("letters.forMe"), letters: forMe },
    { id: "from-me", title: t("letters.fromMe"), letters: fromMe },
    { id: "opened", title: t("letters.opened"), letters: opened.items },
  ];
  return (
    <div className="flex flex-col gap-10">
      {groups.map(
        ({ id, title, letters }) =>
          letters.length > 0 && (
            <section key={id} aria-labelledby={id}>
              <h2 id={id} className="mb-3 text-lg font-semibold">
                {title}
              </h2>
              <ul className="border-t border-rule">
                {letters.map((letter) => (
                  <LetterLine key={letter.id} letter={letter} {...shared} />
                ))}
              </ul>
            </section>
          ),
      )}
    </div>
  );
}
