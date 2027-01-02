import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { countBookings } from "@/features/bookings/service";
import { setPhotoDayAction } from "@/features/media/actions";
import { deleteTripAction } from "@/features/trips/actions";
import { getTrip } from "@/features/trips/service";
import { countWishes } from "@/features/wishes/service";
import { getT } from "@/lib/i18n/server";
import { getToday } from "@/lib/today";
import { BackLink } from "@/components/ui/back-link";
import { lineStyle } from "@/components/format";
import { Imprint } from "@/components/media/imprint";
import { Photo } from "@/components/media/photo";
import { PhotoDays } from "@/components/media/photo-days";
import { PhotoUploader } from "@/components/media/photo-uploader";
import { tidyHref } from "@/components/media/tidy-view";
import { UndatedPhotos } from "@/components/media/undated-photos";
import { LinkButton, buttonClass } from "@/components/ui/button";
import { ConfirmDelete } from "@/components/ui/confirm-delete";
import { EmptyState } from "@/components/ui/empty-state";
import { PlusIcon } from "@/components/ui/icons";
import { SavedTrip } from "@/components/offline/saved-trip";
import { MemoryStops } from "@/components/memory/memory-stops";
import { PlaceList } from "@/components/place/place-list";
import { TripRouteBody } from "@/components/trip/trip-route";
import { Binned } from "../../bin/binned";

type Props = { params: Promise<{ tripId: string }>; searchParams: Promise<{ binned?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { tripId } = await params;
  const trip = await getTrip(tripId);
  return { title: trip?.title ?? undefined };
}

export default async function TripPage({ params, searchParams }: Props) {
  const [{ tripId }, { binned }] = await Promise.all([params, searchParams]);
  const [{ t, locale }, trip, wishes, bookings, today] = await Promise.all([
    getT(),
    getTrip(tripId),
    countWishes(),
    countBookings(tripId),
    getToday(),
  ]);
  if (!trip) notFound();

  const cover = trip.coverThumbUrl ? trip.media.find((m) => m.thumbUrl === trip.coverThumbUrl) : undefined;
  const GRID_LIMIT = 9;

  return (
    <div className="draw flex flex-col gap-10">
      <div>
        <Binned id={binned} />
        <BackLink href="/trips" label={t("nav.trips")} />
        {trip.coverThumbUrl && (
          // The line leaves the photo: a bar in the trip colour sits under the cover
          // and the route below picks it up.
          <div className="print print-lg mb-6 border-b-[5px] border-[var(--line)]" style={lineStyle(trip.id)}>
            <div className="print-frame aspect-[16/10]">
              <Photo
                media={
                  cover ?? { thumbUrl: trip.coverThumbUrl, fullUrl: trip.coverThumbUrl, width: 480, height: 300 }
                }
                variant="full"
                priority
                alt={t("media.coverAlt", { title: trip.title })}
              />
              {cover && <Imprint takenAt={cover.takenAt} />}
            </div>
          </div>
        )}
        <TripRouteBody trip={trip} t={t} locale={locale} headingLevel={1} showDescription />
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <LinkButton href={`/memories/new?trip=${encodeURIComponent(trip.id)}`}>
            <PlusIcon className="h-5 w-5" />
            {t("memories.new")}
          </LinkButton>
          <LinkButton href={`/trips/${trip.id}/places/new`} variant="secondary">
            <PlusIcon className="h-5 w-5" />
            {t("places.new")}
          </LinkButton>
          <LinkButton href={`/trips/${trip.id}/plan`} variant="secondary">
            {t("planner.open")}
          </LinkButton>
          {trip.memories.length + trip.media.length > 0 && (
            <LinkButton href={`/trips/${trip.id}/book`} variant="secondary">
              {t("book.open")}
            </LinkButton>
          )}
        </div>
      </div>

      <section aria-labelledby="trip-photos">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="trip-photos" className="text-lg font-semibold">
            {t("media.title")}
          </h2>
          {trip.media.length > 0 && (
            <div className="-mr-2 flex flex-wrap justify-end">
              <Link href={tidyHref(trip.id)} className="inline-flex min-h-11 items-center px-2 text-accent underline underline-offset-2">
                {t("tidy.open")}
              </Link>
              {trip.media.length > GRID_LIMIT && (
                <Link
                  href={`/gallery?trip=${encodeURIComponent(trip.id)}`}
                  className="inline-flex min-h-11 items-center px-2 text-accent underline underline-offset-2"
                >
                  {t("media.viewAll")}
                </Link>
              )}
            </div>
          )}
        </div>
        <PhotoUploader tripId={trip.id} />
        <UndatedPhotos trip={trip} photos={trip.media.filter((photo) => !photo.takenAt)} today={today} action={setPhotoDayAction} />
        {trip.media.length > 0 ? (
          <div className="mt-4">
            <PhotoDays
              items={trip.media.slice(0, GRID_LIMIT)}
              t={t}
              locale={locale}
              level={3}
              altTitle={trip.title}
              coverThumbUrl={trip.coverThumbUrl}
            />
          </div>
        ) : (
          <p className="mt-3 text-soft">{t("media.empty")}</p>
        )}
      </section>

      <section aria-labelledby="trip-places">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="trip-places" className="text-lg font-semibold">
            {t("trips.places")}
          </h2>
          {wishes > 0 && (
            <Link
              href={`/places/wishes?trip=${encodeURIComponent(trip.id)}`}
              className="-mr-2 inline-flex min-h-11 items-center px-2 text-accent underline underline-offset-2"
            >
              {t("wishes.fromCount", { count: wishes })}
            </Link>
          )}
        </div>
        {trip.places.length > 0 ? (
          <PlaceList places={trip.places} t={t} />
        ) : (
          <EmptyState
            title={t("places.empty.title")}
            body={t("places.empty.body")}
            action={{ href: `/trips/${trip.id}/places/new`, label: t("places.new") }}
          />
        )}
      </section>

      <section aria-labelledby="trip-memories">
        <h2 id="trip-memories" className="mb-4 text-lg font-semibold">
          {t("trips.memories")}
        </h2>
        {trip.memories.length > 0 ? (
          <MemoryStops memories={trip.memories} t={t} locale={locale} draw />
        ) : (
          <EmptyState
            title={t("memories.empty.title")}
            body={t("memories.empty.body")}
            action={{ href: `/memories/new?trip=${encodeURIComponent(trip.id)}`, label: t("memories.new") }}
          />
        )}
      </section>

      <section aria-labelledby="trip-saved">
        <h2 id="trip-saved" className="mb-2 text-lg font-semibold">
          {t("saved.title")}
        </h2>
        <p className="mb-4 max-w-[36rem] text-soft">{t("saved.hint")}</p>
        <SavedTrip tripId={trip.id} hasBookings={bookings > 0} />
      </section>

      <div className="flex flex-col gap-3 border-t border-rule pt-6 sm:flex-row">
        <Link href={`/trips/${trip.id}/edit`} className={buttonClass("secondary")}>
          {t("trips.edit")}
        </Link>
        <ConfirmDelete
          action={deleteTripAction}
          id={trip.id}
          triggerLabel={t("trips.delete")}
          title={t("trips.delete.title")}
          body={t("trips.delete.body", { title: trip.title })}
          confirmLabel={t("trips.delete.confirm")}
          pendingLabel={t("common.deleting")}
          cancelLabel={t("common.cancel")}
        />
      </div>
    </div>
  );
}
