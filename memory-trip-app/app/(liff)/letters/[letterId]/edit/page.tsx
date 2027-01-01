import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { updateLetterAction } from "@/features/letters/actions";
import { daysToChoose } from "@/features/letters/days";
import { getLetter } from "@/features/letters/service";
import { canChange } from "@/features/letters/types";
import { getT } from "@/lib/i18n/server";
import { getToday } from "@/lib/today";
import { letterTitle } from "@/components/format";
import { LetterForm } from "@/components/letter/letter-form";
import { PageHeader } from "@/components/ui/page-header";

type Props = { params: Promise<{ letterId: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("letters.edit") };
}

export default async function EditLetterPage({ params }: Props) {
  const { letterId } = await params;
  const [{ t }, letter, today] = await Promise.all([getT(), getLetter(letterId), getToday()]);
  if (!letter) notFound();
  const letterHref = `/letters/${letter.id}`;
  if (!canChange(letter)) redirect(letterHref); // that page says why
  return (
    <>
      <PageHeader title={t("letters.edit")} back={{ href: letterHref, label: letterTitle(t, letter) }} />
      <LetterForm action={updateLetterAction} letter={letter} to={{ name: letter.other }} days={daysToChoose(today)} cancelHref={letterHref} />
    </>
  );
}
