// What a place of a trip and a wish look like alike.
import Link from "next/link";
import type { PlaceDetails } from "@/features/places/types";
import type { TFunction } from "@/lib/i18n";
import { mapsHref } from "@/components/format";
import { ExternalIcon } from "@/components/ui/icons";

type Props = { place: PlaceDetails; t: TFunction };

/** What is written below the name. */
export function PlaceText({ place }: Pick<Props, "place">) {
  return (
    <>
      {place.address && <p className="text-[0.9375rem] text-soft [overflow-wrap:anywhere]">{place.address}</p>}
      {place.note && <p className="voice user-text mt-1" style={{ lineHeight: 1.85 }}>{place.note}</p>}
    </>
  );
}

export function MapLink({ place, t }: Props) {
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

/** The name, and the way to change it. Where large text leaves no room next to the name, the link goes below it. */
export function PlaceHead({
  place,
  t,
  headingLevel,
  editHref,
  children,
}: Props & { headingLevel: 2 | 3; editHref: string; children?: React.ReactNode }) {
  const Heading = `h${headingLevel}` as "h2" | "h3";
  return (
    <div className="flex flex-wrap items-start gap-x-3">
      <div className="min-w-0 flex-[1_1_8rem]">
        <Heading className="voice text-lg leading-[1.4] font-semibold [overflow-wrap:anywhere]">{place.name}</Heading>
        {children}
      </div>
      <Link
        href={editHref}
        className="-mt-1 -mr-2 inline-flex min-h-11 shrink-0 items-center rounded px-3 text-accent hover:bg-surface-2"
        aria-label={`${t("common.edit")}: ${place.name}`}
      >
        {t("common.edit")}
      </Link>
    </div>
  );
}

/** One line of a list. */
export function PlaceRow({
  place,
  t,
  headingLevel,
  belongsTo,
  editHref,
}: Props & {
  headingLevel: 2 | 3;
  /** Where it is from, if the page does not say so. */
  belongsTo?: { href: string; label: string };
  editHref: string;
}) {
  return (
    <li className="border-b border-rule py-4">
      <PlaceHead place={place} t={t} headingLevel={headingLevel} editHref={editHref}>
        {belongsTo && (
          <Link
            href={belongsTo.href}
            className="inline-flex min-h-11 items-center text-[0.9375rem] leading-snug text-accent underline underline-offset-2"
          >
            {belongsTo.label}
          </Link>
        )}
      </PlaceHead>
      <PlaceText place={place} />
      <div className="-mb-2 mt-1">
        <MapLink place={place} t={t} />
      </div>
    </li>
  );
}
