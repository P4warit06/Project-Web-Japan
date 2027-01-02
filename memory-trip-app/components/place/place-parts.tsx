// What a place of a trip, a wish and a booking look like alike.
import Link from "next/link";
import type { PlaceDetails } from "@/features/places/types";
import type { TFunction } from "@/lib/i18n";
import { mapsHref } from "@/components/format";
import { ExternalIcon } from "@/components/ui/icons";
import { LineHead } from "@/components/ui/line-head";

/** What is written below the name. */
export function PlaceText({ place }: { place: Pick<PlaceDetails, "address" | "note"> }) {
  return (
    <>
      {place.address && <p className="text-[0.9375rem] text-soft [overflow-wrap:anywhere]">{place.address}</p>}
      {place.note && <p className="voice user-text mt-1" style={{ lineHeight: 1.85 }}>{place.note}</p>}
    </>
  );
}

export function MapLink({ place, t }: { place: Parameters<typeof mapsHref>[0]; t: TFunction }) {
  return (
    <a
      href={mapsHref(place)}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 items-center gap-1.5 text-[0.9375rem] text-accent underline underline-offset-2"
    >
      {t("places.openMap")}
      <ExternalIcon className="h-4 w-4" />
    </a>
  );
}

/** One line of a list. */
export function PlaceRow({
  place,
  t,
  headingLevel,
  belongsTo,
  editHref,
}: {
  place: PlaceDetails;
  t: TFunction;
  headingLevel: 2 | 3;
  /** Where it is from, if the page does not say so. */
  belongsTo?: { href: string; label: string };
  editHref: string;
}) {
  return (
    <li className="border-b border-rule py-4">
      <LineHead name={place.name} t={t} headingLevel={headingLevel} editHref={editHref}>
        {belongsTo && (
          <Link
            href={belongsTo.href}
            className="inline-flex min-h-11 items-center text-[0.9375rem] leading-snug text-accent underline underline-offset-2"
          >
            {belongsTo.label}
          </Link>
        )}
      </LineHead>
      <PlaceText place={place} />
      <div className="-mb-2 mt-1">
        <MapLink place={place} t={t} />
      </div>
    </li>
  );
}
