import Link from "next/link";
import { searchHref } from "@/features/search/address";
import type { Found, SearchQuery, SearchResults as Results } from "@/features/search/types";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { countLabel } from "@/components/format";
import { MemoryStops } from "@/components/memory/memory-stops";
import { PlaceList } from "@/components/place/place-list";
import { PlaceRow } from "@/components/place/place-parts";
import { TripRouteList } from "@/components/trip/trip-route";
import { EmptyState } from "@/components/ui/empty-state";
import { Pager } from "@/components/ui/pager";

const KINDS = ["trips", "places", "wishes", "memories"] as const;
type Kind = (typeof KINDS)[number];

/** What was asked, and "Found: 1 trip, 12 memories" or that there is nothing. With the question, because a screen
 *  reader says nothing when two searches in a row find the same number. */
export function summaryOf({ text, tag, mood }: SearchQuery, results: Results, t: TFunction, locale: Locale): string {
  const asked = [text, tag && `#${tag}`, mood && t(`mood.${mood}`)].filter(Boolean).join(", ");
  const list = KINDS.filter((kind) => results[kind].total > 0).map((kind) => countLabel(t, locale, kind, results[kind].total));
  return `${asked}. ${list.length > 0 ? t("search.found", { list: list.join(", ") }) : t("search.none")}`;
}

type Texts = { t: TFunction; locale: Locale };

function Group({ kind, found, t, locale, children }: Texts & { kind: Kind; found: Found<unknown>; children: React.ReactNode }) {
  const { total, items } = found;
  if (total === 0) return null;
  return (
    <section aria-labelledby={`found-${kind}`}>
      <h2 id={`found-${kind}`} className="mb-4 text-lg font-semibold">
        {countLabel(t, locale, kind, total)}
      </h2>
      {children}
      {kind !== "memories" && total > items.length && (
        <p className="mt-4 text-soft">{t("search.some", { shown: items.length, total })}</p>
      )}
    </section>
  );
}

/** What was found, one group for each kind. A group without anything is left out. */
export function SearchResults({ query, results, t, locale }: Texts & { query: SearchQuery; results: Results }) {
  const { trips, places, wishes, memories } = results;
  const hasFilter = Boolean(query.tag || query.mood);
  const withoutFilter = { href: searchHref({ text: query.text }), label: t("search.clear") };

  if (KINDS.every((kind) => results[kind].total === 0)) {
    return (
      <EmptyState
        title={t("search.none")}
        body={t(hasFilter ? "search.none.filters" : "search.none.words")}
        action={hasFilter ? withoutFilter : undefined}
      />
    );
  }
  return (
    <div className="flex flex-col gap-10">
      {hasFilter && (
        <Link href={withoutFilter.href} className="btn btn-ghost -mt-4 -mb-6 -ml-2 self-start">
          {withoutFilter.label}
        </Link>
      )}
      {memories.isFirstPage && (
        <>
          <Group kind="trips" found={trips} t={t} locale={locale}>
            <TripRouteList trips={trips.items} t={t} locale={locale} words={query.words} />
          </Group>
          <Group kind="places" found={places} t={t} locale={locale}>
            <PlaceList places={places.items} t={t} showTrip headingLevel={3} />
          </Group>
          <Group kind="wishes" found={wishes} t={t} locale={locale}>
            <ul className="border-t border-rule">
              {wishes.items.map((wish) => (
                <PlaceRow
                  key={wish.id}
                  place={wish}
                  t={t}
                  headingLevel={3}
                  belongsTo={{ href: `/places/wishes#wish-${wish.id}`, label: t("wishes.onList") }}
                  editHref={`/places/wishes/${wish.id}/edit`}
                />
              ))}
            </ul>
          </Group>
        </>
      )}
      <Group kind="memories" found={memories} t={t} locale={locale}>
        <MemoryStops memories={memories.items} t={t} locale={locale} showTrip tone="neutral" words={query.words} />
        <Pager
          basePath={searchHref(query)}
          nextCursor={memories.nextCursor}
          hasCursor={!memories.isFirstPage}
          moreLabel={t("common.loadMore")}
          firstLabel={t("common.backToNewest")}
        />
      </Group>
    </div>
  );
}
