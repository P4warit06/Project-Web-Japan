import type { Metadata } from "next";
import Link from "next/link";
import { idInAddress } from "@/features/common/form";
import { listTrips } from "@/features/trips/service";
import { listYears } from "@/features/years/service";
import { yearHref } from "@/features/years/urls";
import { getT } from "@/lib/i18n/server";
import { LinkButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Pager } from "@/components/ui/pager";
import { PlusIcon } from "@/components/ui/icons";
import { SearchLink } from "@/components/search/search-link";
import { TripRouteList } from "@/components/trip/trip-route";
import { Binned } from "../bin/binned";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("nav.trips") };
}

export default async function TripsPage({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string | string[]; binned?: string | string[] }>;
}) {
  const { cursor: raw, binned } = await searchParams;
  const cursor = idInAddress(raw);
  const [{ t, locale }, page, [latestYear]] = await Promise.all([getT(), listTrips(cursor), listYears()]);
  return (
    <>
      <Binned id={binned} />
      <PageHeader
        title={t("nav.trips")}
        actions={
          <LinkButton href="/trips/new">
            <PlusIcon className="h-5 w-5" />
            {t("trips.new")}
          </LinkButton>
        }
      >
        <div className="-ml-2 mt-1 flex flex-wrap gap-x-2">
          <Link href="/places" className="btn btn-ghost">
            {t("places.all")}
          </Link>
          <Link href="/places/wishes" className="btn btn-ghost">
            {t("wishes.title")}
          </Link>
          {latestYear && (
            <Link href={yearHref(latestYear)} className="btn btn-ghost">
              {t("year.open")}
            </Link>
          )}
          <SearchLink t={t} />
        </div>
      </PageHeader>
      {page.items.length === 0 ? (
        <EmptyState
          title={t("trips.empty.title")}
          body={t("trips.empty.body")}
          action={{ href: "/trips/new", label: t("trips.new") }}
        />
      ) : (
        <TripRouteList trips={page.items} t={t} locale={locale} headingLevel={2} />
      )}
      <Pager
        basePath="/trips"
        nextCursor={page.nextCursor}
        hasCursor={Boolean(cursor)}
        moreLabel={t("common.loadMore")}
        firstLabel={t("common.backToNewest")}
      />
    </>
  );
}
