import type { Metadata } from "next";
import { asksForSomething, readSearch } from "@/features/search/schema";
import { listTags, searchBook } from "@/features/search/service";
import { getT } from "@/lib/i18n/server";
import { SearchPageBody } from "@/components/search/search-page-body";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("search.title") };
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = readSearch(await searchParams);
  const [{ t, locale }, tags, results] = await Promise.all([
    getT(),
    listTags(),
    asksForSomething(query) ? searchBook(query) : null,
  ]);
  return <SearchPageBody query={query} tags={tags} results={results} t={t} locale={locale} />;
}
