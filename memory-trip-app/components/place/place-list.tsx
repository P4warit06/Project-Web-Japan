import type { PlaceDTO, PlaceWithTrip } from "@/features/places/types";
import type { TFunction } from "@/lib/i18n";
import { PlaceRow } from "./place-parts";

export function PlaceList({
  places,
  t,
  showTrip = false,
  headingLevel = showTrip ? 2 : 3,
}: {
  places: (PlaceDTO | PlaceWithTrip)[];
  t: TFunction;
  /** For the page of all places: names the trip, and the list stands directly under the tabs and their line. */
  showTrip?: boolean;
  headingLevel?: 2 | 3;
}) {
  return (
    <ul className={showTrip ? undefined : "border-t border-rule"}>
      {places.map((place) => (
        <PlaceRow
          key={place.id}
          place={place}
          t={t}
          headingLevel={headingLevel}
          belongsTo={showTrip && "tripTitle" in place ? { href: `/trips/${place.tripId}`, label: place.tripTitle } : undefined}
          editHref={`/trips/${place.tripId}/places/${place.id}/edit`}
        />
      ))}
    </ul>
  );
}
