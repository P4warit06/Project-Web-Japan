import { STILL_TO_TIDY, type StillToTidy, type TidyDTO } from "@/features/media/types";
import type { TripHead } from "@/features/trips/types";
import type { TFunction } from "@/lib/i18n";
import { ChipLinks } from "@/components/ui/chip-links";
import { PageHeader } from "@/components/ui/page-header";
import { TidyPhotos } from "./tidy-photos";
import type { TidyActions } from "./tidy-sheets";

/** The address of the page, with all photos of the trip or only those that still need something. */
export const tidyHref = (tripId: string, only?: StillToTidy) => `/trips/${tripId}/photos${only ? `?show=${only}` : ""}`;

/** What stands behind `?show=` in the address, if it is one of ours. */
export const readShow = (show: unknown): StillToTidy | undefined => STILL_TO_TIDY.find((only) => only === show);

/** The page for tidying: which photos to see, and then the photos. */
export function TidyView({
  trip,
  tidy: { photos, memories, counts },
  only,
  today,
  actions,
  t,
}: {
  trip: TripHead;
  tidy: TidyDTO;
  only?: StillToTidy;
  today: string;
  actions: TidyActions;
  t: TFunction;
}) {
  return (
    <>
      <PageHeader title={t("tidy.title")} back={{ href: `/trips/${trip.id}`, label: trip.title }} />
      {counts.all > 0 && (
        <ChipLinks
          label={t("tidy.show")}
          links={[undefined, ...STILL_TO_TIDY].map((choice) => ({
            href: tidyHref(trip.id, choice),
            name: t(`tidy.show.${choice ?? "all"}`, { count: counts[choice ?? "all"] }),
            isCurrent: choice === only,
          }))}
        />
      )}
      <TidyPhotos
        trip={trip}
        photos={photos}
        memories={memories}
        nothing={t(only && counts.all > 0 ? `tidy.nothing.${only}` : "media.empty")}
        today={today}
        actions={actions}
      />
    </>
  );
}
