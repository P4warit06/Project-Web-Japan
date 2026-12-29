import Link from "next/link";
import { searchHref } from "@/features/search/address";
import type { SearchQuery, SearchResults as Results } from "@/features/search/types";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { PageHeader } from "@/components/ui/page-header";
import { SearchForm } from "./search-form";
import { SearchResults, summaryOf } from "./search-results";
import { TagIndex } from "./tag-index";

/** The whole search page. `results` is null as long as nothing is asked. */
export function SearchPageBody({
  query,
  tags,
  results,
  t,
  locale,
}: {
  query: SearchQuery;
  tags: string[];
  results: Results | null;
  t: TFunction;
  locale: Locale;
}) {
  const { text, tag, mood } = query;
  return (
    <>
      <PageHeader title={t("search.title")} />
      {/* A new form for each search, so that it shows what the address says, also after Back. */}
      <SearchForm key={searchHref(query)} query={{ text, tag, mood }} tags={tags} />
      {(tag || mood) && (
        <Link href={searchHref({ text })} className="btn btn-ghost mt-2 -ml-2">
          {t("search.clear")}
        </Link>
      )}
      {query.cut && <p className="mt-4 text-soft">{t("search.cut")}</p>}
      {/* Always there, so that a screen reader notices when it changes. */}
      <p role="status" className="sr-only">
        {results && summaryOf(results, t, locale)}
      </p>
      <div className="mt-10">
        {results ? <SearchResults query={query} results={results} t={t} locale={locale} /> : <TagIndex tags={tags} t={t} />}
      </div>
    </>
  );
}
