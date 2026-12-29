import { searchHref } from "@/features/search/address";
import type { Found, SearchQuery, SearchResults as Results } from "@/features/search/types";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { countLabel } from "@/components/format";
import { MemoryStops } from "@/components/memory/memory-stops";
import { PlaceList } from "@/components/place/place-list";
import { TripRouteList } from "@/components/trip/trip-route";
import { EmptyState } from "@/components/ui/empty-state";
import { Pager } from "@/components/ui/pager";

const KINDS = ["trips", "places", "memories"] as const;
type Kind = (typeof KINDS)[number];

/** "Found: 1 trip, 12 memories", or that there is nothing. */
export function summaryOf(results: Results, t: TFunction, locale: Locale): string {
  const list = KINDS.filter((kind) => results[kind].total > 0).map((kind) => countLabel(t, locale, kind, results[kind].total));
  return list.length > 0 ? t("search.found", { list: list.join(", ") }) : t("search.none");
}

/** What was found, in three groups. A group without anything is left out. */
export function SearchResults({ query, results, t, locale }: { query: SearchQuery; results: Results; t: TFunction; locale: Locale }) {
  const { trips, places, memories } = results;
  const { text, tag, mood } = query;

  if (trips.total + places.total + memories.total === 0) {
    const hasFilter = Boolean(tag || mood);
    return (
      <EmptyState
        title={t("search.none")}
        body={t(hasFilter ? "search.none.filters" : "search.none.words")}
        action={hasFilter ? { href: searchHref({ text }), label: t("search.clear") } : undefined}
      />
    );
  }

  const group = (kind: Kind, found: Found<unknown>, children: React.ReactNode) =>
    found.total > 0 && (
      <section aria-labelledby={`found-${kind}`}>
        <h2 id={`found-${kind}`} className="mb-4 text-lg font-semibold">
          {countLabel(t, locale, kind, found.total)}
        </h2>
        {children}
      </section>
    );
  const someOf = ({ total, items }: Found<unknown>) =>
    total > items.length && <p className="mt-4 text-soft">{t("search.some", { shown: items.length, total })}</p>;

  return (
    <div className="flex flex-col gap-10">
      {memories.isFirstPage && (
        <>
          {group("trips", trips, <><TripRouteList trips={trips.items} t={t} locale={locale} />{someOf(trips)}</>)}
          {group("places", places, <><PlaceList places={places.items} t={t} showTrip headingLevel={3} />{someOf(places)}</>)}
        </>
      )}
      {group(
        "memories",
        memories,
        <>
          <MemoryStops memories={memories.items} t={t} locale={locale} showTrip tone="neutral" words={query.words} />
          <Pager
            basePath={searchHref(query)}
            nextCursor={memories.nextCursor}
            hasCursor={!memories.isFirstPage}
            moreLabel={t("common.loadMore")}
            firstLabel={t("common.backToNewest")}
          />
        </>,
      )}
    </div>
  );
}
