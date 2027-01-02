import Link from "next/link";
import { formatDate, lineStyle } from "@/components/format";
import { Imprint } from "@/components/media/imprint";
import { Photo } from "@/components/media/photo";
import { GALLERY_HEARTS, GalleryView } from "@/components/media/gallery-view";
import { readHearts } from "@/components/media/heart-choice";
import { PhotoDayForm } from "@/components/media/photo-day-form";
import { PhotoHeart } from "@/components/media/photo-heart";
import { BackLink } from "@/components/ui/back-link";
import { buttonClass } from "@/components/ui/button";
import { ConfirmDelete } from "@/components/ui/confirm-delete";
import { SubmitButton } from "@/components/ui/submit-button";
import { deleteMediaAction, setPhotoDayAction, setPhotoHeartsAction, setTripCoverAction } from "../actions";
import { DEMO_PEOPLE, getMedia, getTrip, listMedia } from "../data";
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
  const hearts = readHearts(GALLERY_HEARTS, query.get("hearts"));
  return (
    <>
      <Binned />
      <GalleryView items={listMedia(s, tripId, hearts)} trip={trip} hearts={hearts} alone={false} t={t} locale={locale} />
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

      <PhotoHeart photo={media} me={DEMO_PEOPLE[0].id} action={setPhotoHeartsAction} />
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
