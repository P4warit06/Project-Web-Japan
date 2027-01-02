import Link from "next/link";
import { formatDate, lineStyle } from "@/components/format";
import { Imprint } from "@/components/media/imprint";
import { Photo } from "@/components/media/photo";
import { PhotoDayForm } from "@/components/media/photo-day-form";
import { PhotoDays } from "@/components/media/photo-days";
import { tidyHref } from "@/components/media/tidy-view";
import { BackLink } from "@/components/ui/back-link";
import { buttonClass } from "@/components/ui/button";
import { ConfirmDelete } from "@/components/ui/confirm-delete";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { SubmitButton } from "@/components/ui/submit-button";
import { deleteMediaAction, setPhotoDayAction, setTripCoverAction } from "../actions";
import { getMedia, getTrip, listMedia } from "../data";
import { useLocation } from "../router";
import { NotFound, today, useTitle, useView } from "../view";
import { Binned } from "./bin";

export function GalleryPage() {
  const { t, locale, s } = useView();
  const { query } = useLocation();
  useTitle(t("nav.gallery"));
  const tripId = query.get("trip") || undefined;
  const trip = tripId ? getTrip(s, tripId) : null;
  if (tripId && !trip) return <NotFound />;
  const items = listMedia(s, tripId);
  return (
    <>
      <Binned />
      <PageHeader title={t("nav.gallery")}>
        {trip && (
          <p className="mt-1 text-soft">
            {t("gallery.filteredBy", { title: trip.title })}{" "}
            <Link href="/gallery" className="mr-4 inline-flex min-h-11 items-center text-accent underline underline-offset-2">
              {t("gallery.showAll")}
            </Link>
            {items.length > 0 && (
              <Link href={tidyHref(trip.id)} className="inline-flex min-h-11 items-center text-accent underline underline-offset-2">
                {t("tidy.openTrip")}
              </Link>
            )}
          </p>
        )}
      </PageHeader>
      {items.length === 0 ? (
        <EmptyState
          title={t("gallery.empty.title")}
          body={t("gallery.empty.body")}
          action={{ href: trip ? `/trips/${trip.id}` : "/trips", label: trip ? trip.title : t("nav.trips") }}
        />
      ) : (
        <PhotoDays items={items} t={t} locale={locale} level={2} atTop />
      )}
    </>
  );
}

export function PhotoPage({ mediaId }: { mediaId: string }) {
  const { t, locale, s } = useView();
  const media = getMedia(s, mediaId);
  useTitle(media?.tripTitle);
  if (!media) return <NotFound />;
  const trip = getTrip(s, media.tripId);
  const isCover = Boolean(trip?.coverThumbUrl && trip.coverThumbUrl === media.thumbUrl);
  const here = `/gallery/${media.id}`;

  return (
    <article>
      <BackLink href="/gallery" label={t("nav.gallery")} />
      <div className="print print-lg mx-auto mb-2 border-b-[5px] border-[var(--line)]" style={lineStyle(media.tripId)}>
        <div className="print-frame mx-auto max-h-[72dvh]" style={{ aspectRatio: `${media.width} / ${media.height}` }}>
          <Photo media={media} variant="full" priority alt={t("media.alt", { title: media.tripTitle, n: 1 })} className="!object-contain" />
          <Imprint takenAt={media.takenAt} />
        </div>
      </div>

      <PhotoDayForm id={media.id} takenAt={media.takenAt} today={today()} action={setPhotoDayAction} />
      <p className="mt-1 text-[0.9375rem] text-soft">{t("media.addedOn", { date: formatDate(media.createdAt, locale) })}</p>
      <div className="mt-1 flex flex-wrap items-center gap-x-5">
        <h1 className="voice text-lg font-semibold [overflow-wrap:anywhere]">
          <Link href={`/trips/${media.tripId}`} className="inline-flex min-h-11 items-center text-accent underline underline-offset-2">
            {media.tripTitle}
          </Link>
        </h1>
        {media.memoryId && (
          <Link href={`/memories/${media.memoryId}`} className="inline-flex min-h-11 items-center text-accent underline underline-offset-2">
            {t("media.fromMemory")}
          </Link>
        )}
      </div>
      {isCover && <p className="text-[0.9375rem] text-soft">{t("media.isCover")}</p>}

      <div className="mt-8 flex flex-col gap-3 border-t border-rule pt-6 sm:flex-row">
        <form action={setTripCoverAction}>
          <input type="hidden" name="tripId" value={media.tripId} />
          <input type="hidden" name="mediaId" value={isCover ? "" : media.id} />
          <input type="hidden" name="returnTo" value={here} />
          <SubmitButton
            label={isCover ? t("media.removeCover") : t("media.setCover")}
            pendingLabel={t("common.saving")}
            variant="secondary"
            className="w-full sm:w-auto"
          />
        </form>
        <ConfirmDelete
          action={deleteMediaAction}
          id={media.id}
          extraFields={{ returnTo: "/gallery" }}
          triggerLabel={t("media.delete")}
          title={t("media.delete.title")}
          body={t("media.delete.body")}
          confirmLabel={t("media.delete.confirm")}
          pendingLabel={t("common.deleting")}
          cancelLabel={t("common.cancel")}
          triggerClassName={buttonClass("quiet-danger")}
        />
      </div>
    </article>
  );
}
