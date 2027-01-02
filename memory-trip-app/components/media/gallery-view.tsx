import Link from "next/link";
import type { Hearts, MediaWithTrip } from "@/features/media/types";
import type { TripHead } from "@/features/trips/types";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { galleryHref } from "@/components/format";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { HeartChoice, NoHearts } from "./heart-choice";
import { PhotoDays } from "./photo-days";
import { tidyHref } from "./tidy-view";

/** What the gallery can show besides all photos. */
export const GALLERY_HEARTS = ["mine", "both"] as const satisfies Hearts[];

/** The gallery: all photos of the book, only those of one trip, or only those with hearts. */
export function GalleryView({
  items,
  trip,
  hearts,
  alone,
  t,
  locale,
}: {
  items: MediaWithTrip[];
  trip: TripHead | null;
  hearts?: Hearts;
  /** Is nobody else in the book (yet)? */
  alone: boolean;
  t: TFunction;
  locale: Locale;
}) {
  const hrefOf = (choice?: Hearts) => galleryHref({ tripId: trip?.id, hearts: choice });
  const hasPhotos = items.length > 0 || hearts !== undefined; // it has some, or nobody can know
  return (
    <>
      <PageHeader title={t("nav.gallery")}>
        {trip && (
          <p className="mt-1 text-soft">
            {t("gallery.filteredBy", { title: trip.title })}{" "}
            <Link href="/gallery" className="mr-4 inline-flex min-h-11 items-center text-accent underline underline-offset-2">
              {t("gallery.showAll")}
            </Link>
            {hasPhotos && (
              <Link href={tidyHref(trip.id)} className="inline-flex min-h-11 items-center text-accent underline underline-offset-2">
                {t("tidy.openTrip")}
              </Link>
            )}
          </p>
        )}
      </PageHeader>
      {hasPhotos && (
        <div className="-mt-2 mb-6">
          <HeartChoice choices={GALLERY_HEARTS} current={hearts} alone={alone} hrefOf={hrefOf} t={t} />
        </div>
      )}
      {items.length > 0 ? (
        <PhotoDays items={items} t={t} locale={locale} level={2} atTop />
      ) : hearts ? (
        <NoHearts hearts={hearts} allHref={hrefOf()} t={t} />
      ) : (
        <EmptyState
          title={t("gallery.empty.title")}
          body={t("gallery.empty.body")}
          action={{ href: trip ? `/trips/${trip.id}` : "/trips", label: trip ? trip.title : t("nav.trips") }}
        />
      )}
    </>
  );
}
