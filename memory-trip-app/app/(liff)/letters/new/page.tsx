import type { Metadata } from "next";
import { createLetterAction } from "@/features/letters/actions";
import { daysToChoose } from "@/features/letters/days";
import { getPartner } from "@/features/letters/service";
import { getT } from "@/lib/i18n/server";
import { getToday } from "@/lib/today";
import { LetterForm } from "@/components/letter/letter-form";
import { PageHeader } from "@/components/ui/page-header";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("letters.new") };
}

export default async function NewLetterPage() {
  const [{ t }, partner, today] = await Promise.all([getT(), getPartner(), getToday()]);
  return (
    <>
      <PageHeader title={t("letters.new")} back={{ href: "/letters", label: t("letters.title") }} />
      {partner ? (
        <>
          <p className="mb-6 max-w-[36rem] text-soft">{t("letters.hint", { name: partner.name })}</p>
          <LetterForm action={createLetterAction} to={partner} days={daysToChoose(today)} cancelHref="/letters" />
        </>
      ) : (
        <p className="max-w-[36rem] text-soft">{t("letters.alone")}</p>
      )}
    </>
  );
}
