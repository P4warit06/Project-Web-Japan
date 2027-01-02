import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPartner } from "@/features/auth/dal";
import { idInAddress } from "@/features/common/form";
import { listMedia } from "@/features/media/service";
import { getTripHead } from "@/features/trips/service";
import { getT } from "@/lib/i18n/server";
import { galleryHref } from "@/components/format";
import { GALLERY_HEARTS, GalleryView } from "@/components/media/gallery-view";
import { readHearts } from "@/components/media/heart-choice";
import { Pager } from "@/components/ui/pager";
import { Binned } from "../bin/binned";

type Query = Partial<Record<"cursor" | "trip" | "hearts" | "binned", string | string[]>>;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("nav.gallery") };
}

export default async function GalleryPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const cursor = idInAddress(query.cursor);
  const tripId = idInAddress(query.trip);
  const hearts = readHearts(GALLERY_HEARTS, query.hearts);
  const [{ t, locale }, page, trip, partner] = await Promise.all([
    getT(),
    listMedia({ tripId, cursor, hearts }),
    tripId ? getTripHead(tripId) : null,
    getPartner(),
  ]);
  if (tripId && !trip) notFound();

  return (
    <>
      <Binned id={query.binned} />
      <GalleryView items={page.items} trip={trip} hearts={hearts} alone={!partner} t={t} locale={locale} />
      <Pager
        basePath={galleryHref({ tripId, hearts })}
        nextCursor={page.nextCursor}
        hasCursor={Boolean(cursor)}
        moreLabel={t("common.loadMore")}
        firstLabel={t("common.backToNewest")}
      />
    </>
  );
}
