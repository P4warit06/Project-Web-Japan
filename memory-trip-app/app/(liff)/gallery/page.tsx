import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { idInAddress } from "@/features/common/form";
import { listMedia } from "@/features/media/service";
import { getTrip } from "@/features/trips/service";
import { getT } from "@/lib/i18n/server";
import { PhotoDays } from "@/components/media/photo-days";
import { tidyHref } from "@/components/media/tidy-view";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Pager } from "@/components/ui/pager";
import { Binned } from "../bin/binned";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("nav.gallery") };
}

export default async function GalleryPage({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string | string[]; trip?: string | string[]; binned?: string | string[] }>;
}) {
  const { cursor: rawCursor, trip: rawTrip, binned } = await searchParams;
  const cursor = idInAddress(rawCursor);
  const tripId = idInAddress(rawTrip);
  const [{ t, locale }, page, trip] = await Promise.all([
    getT(),
    listMedia({ tripId, cursor }),
    tripId ? getTrip(tripId) : Promise.resolve(null),
  ]);
  if (tripId && !trip) notFound();
  const basePath = tripId ? `/gallery?trip=${encodeURIComponent(tripId)}` : "/gallery";

  return (
    <>
      <Binned id={binned} />
      <PageHeader title={t("nav.gallery")}>
        {trip && (
          <p className="mt-1 text-soft">
            {t("gallery.filteredBy", { title: trip.title })}{" "}
            <Link href="/gallery" className="mr-4 inline-flex min-h-11 items-center text-accent underline underline-offset-2">
              {t("gallery.showAll")}
            </Link>
            {page.items.length > 0 && (
              <Link href={tidyHref(trip.id)} className="inline-flex min-h-11 items-center text-accent underline underline-offset-2">
                {t("tidy.openTrip")}
              </Link>
            )}
          </p>
        )}
      </PageHeader>
      {page.items.length === 0 ? (
        <EmptyState
          title={t("gallery.empty.title")}
          body={t("gallery.empty.body")}
          action={{ href: trip ? `/trips/${trip.id}` : "/trips", label: trip ? trip.title : t("nav.trips") }}
        />
      ) : (
        <PhotoDays items={page.items} t={t} locale={locale} level={2} atTop />
      )}
      <Pager
        basePath={basePath}
        nextCursor={page.nextCursor}
        hasCursor={Boolean(cursor)}
        moreLabel={t("common.loadMore")}
        firstLabel={t("common.backToNewest")}
      />
    </>
  );
}
