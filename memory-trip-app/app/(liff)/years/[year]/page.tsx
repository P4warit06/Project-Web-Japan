import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getYear, listYears } from "@/features/years/service";
import { readYear } from "@/features/years/year";
import { getT } from "@/lib/i18n/server";
import { YearView } from "@/components/year/year-view";

type Props = { params: Promise<{ year: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ t }, year] = await Promise.all([getT(), params.then((p) => readYear(p.year))]);
  return year === null ? {} : { title: t("year.title", { year }) };
}

export default async function YearPage({ params }: Props) {
  const year = readYear((await params).year);
  if (year === null) notFound();
  const [{ t, locale }, data, years] = await Promise.all([getT(), getYear(year), listYears()]);
  return <YearView year={data} years={years} t={t} locale={locale} />;
}
