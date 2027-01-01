import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { safetyReply } from "@/features/chat/respond";
import { deleteLetterAction } from "@/features/letters/actions";
import { getLetter } from "@/features/letters/service";
import { canChange, type LetterDTO } from "@/features/letters/types";
import type { TFunction } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { formatLongDay, letterDay, letterTitle } from "@/components/format";
import { Postmark } from "@/components/letter/postmark";
import { SafetyCard } from "@/components/safety/safety-card";
import { BackLink } from "@/components/ui/back-link";
import { buttonClass } from "@/components/ui/button";
import { ConfirmDelete } from "@/components/ui/confirm-delete";

type Props = { params: Promise<{ letterId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ t }, letter] = await Promise.all([getT(), getLetter((await params).letterId)]);
  return { title: letter ? letterTitle(t, letter) : undefined };
}

/** For the one who wrote it: what becomes of it. */
function whatNext(t: TFunction, { isOpened, isReady, other }: LetterDTO): string {
  if (other === null) return t("letters.mine.never");
  if (isOpened) return t("letters.mine.opened", { name: other });
  return t(isReady ? "letters.mine.ready" : "letters.mine.waits", { name: other });
}

export default async function LetterPage({ params }: Props) {
  const { letterId } = await params;
  const [{ t, locale }, letter] = await Promise.all([getT(), getLetter(letterId)]);
  if (!letter) notFound();
  // Only for the one who wrote it, and only until it is opened: it says that nobody else has been told.
  const safety = letter.isMine && !letter.isOpened ? safetyReply(letter.content, locale, "letter") : null;
  return (
    <article>
      <BackLink href="/letters" label={t("letters.title")} />
      <header className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Postmark letter={letter} locale={locale} className="h-24 w-24" />
        <div className="min-w-0 flex-[1_1_10rem]">
          <h1 className="voice text-[1.75rem] leading-[1.35] font-semibold [overflow-wrap:anywhere]">{letterTitle(t, letter)}</h1>
          <p className="text-[0.9375rem] text-soft">{letterDay(t, letter, locale)}</p>
          <p className="text-[0.9375rem] text-soft">{t("letters.writtenOn", { day: formatLongDay(letter.writtenOn, locale) })}</p>
        </div>
      </header>
      {letter.isMine && <p className="note mt-6 max-w-[36rem]">{whatNext(t, letter)}</p>}
      {safety && (
        <div className="mt-6 max-w-[36rem]">
          <SafetyCard content={safety.content} t={t} />
        </div>
      )}
      <p className="voice user-text mt-8 max-w-[36rem] text-[1.125rem]" style={{ lineHeight: 1.95 }}>
        {letter.content}
      </p>
      <LetterButtons letter={letter} t={t} />
    </article>
  );
}

/** An opened letter belongs to the one who got it: whoever wrote it can only read it. */
function LetterButtons({ letter, t }: { letter: LetterDTO; t: TFunction }) {
  const { id, isMine, isOpened, other } = letter;
  if (isMine && isOpened) return null;
  const takesBack = isMine && other !== null;
  const words = takesBack
    ? {
        triggerLabel: t("letters.takeBack"),
        title: t("letters.takeBack.title"),
        body: t("letters.takeBack.body", { name: other }),
        confirmLabel: t("letters.takeBack.confirm"),
      }
    : {
        triggerLabel: t("letters.delete"),
        title: t("letters.delete.title"),
        body: other === null ? t("letters.delete.body") : t("letters.delete.bodyBoth", { name: other }),
        confirmLabel: t("letters.delete.confirm"),
      };
  return (
    <div className="mt-10 flex flex-col gap-3 border-t border-rule pt-6 sm:flex-row">
      {canChange(letter) && (
        <Link href={`/letters/${id}/edit`} className={buttonClass("secondary")}>
          {t("letters.edit")}
        </Link>
      )}
      <ConfirmDelete action={deleteLetterAction} id={id} {...words} pendingLabel={t("common.deleting")} cancelLabel={t("common.cancel")} />
    </div>
  );
}
