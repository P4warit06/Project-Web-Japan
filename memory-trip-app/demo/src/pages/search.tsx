import { SearchPageBody } from "@/components/search/search-page-body";
import { asksForSomething, readSearch } from "@/features/search/schema";
import { listTags, search } from "../data";
import { useLocation } from "../router";
import { useTitle, useView } from "../view";

export function SearchPage() {
  const { t, locale, s } = useView();
  const { query: address } = useLocation();
  useTitle(t("search.title"));
  const query = readSearch(Object.fromEntries(address));
  return (
    <SearchPageBody
      query={query}
      tags={listTags(s)}
      results={asksForSomething(query) ? search(s, query) : null}
      t={t}
      locale={locale}
    />
  );
}
