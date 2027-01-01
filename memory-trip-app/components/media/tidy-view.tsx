import Link from "next/link";
import { STILL_TO_TIDY, type StillToTidy, type TidyDTO } from "@/features/media/types";
import type { TripHead } from "@/features/trips/types";
import type { TFunction } from "@/lib/i18n";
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
        <nav aria-label={t("tidy.show")}>
          <ul className="flex flex-wrap gap-2">
            {[undefined, ...STILL_TO_TIDY].map((choice) => (
              <li key={choice ?? "all"}>
                <Link href={tidyHref(trip.id, choice)} aria-current={choice === only ? "true" : undefined} className="chip tabular-nums">
                  {t(`tidy.show.${choice ?? "all"}`, { count: counts[choice ?? "all"] })}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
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
