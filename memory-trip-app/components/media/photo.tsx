import type { MediaDTO, MediaWithTrip } from "@/features/media/types";
import type { TFunction } from "@/lib/i18n";
import { Stagger } from "@/components/motion/reveal";
import { PrintTile } from "./print-tile";

/** Photos need the session cookie, so they are plain same-origin <img> (not next/image,
 *  whose optimizer fetches without the cookie). Width/height come from the DTO and the
 *  wrapper reserves the space, so nothing jumps while images load. */
export function Photo({
  media,
  alt,
  variant = "thumb",
  className = "",
  priority = false,
}: {
  media: Pick<MediaDTO, "thumbUrl" | "fullUrl" | "width" | "height">;
  alt: string;
  variant?: "thumb" | "full";
  className?: string;
  priority?: boolean;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={variant === "full" ? media.fullUrl : media.thumbUrl}
      alt={alt}
      width={media.width}
      height={media.height}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      className={`block h-full w-full object-cover ${className}`}
    />
  );
}

const FIRST_ROWS = 6; // two rows on a phone

/** With its trip and its hearts only where a page shows them. */
export type GridPhoto = MediaDTO & Partial<Pick<MediaWithTrip, "tripTitle" | "hearts">>;

/** Grid of photo prints linking to the photo page. Alt text comes from titles. */
export function PhotoGrid({
  items,
  t,
  altTitle = "",
  coverThumbUrl,
  atTop = false,
  from = 0,
  most = "[--most:3] md:[--most:4]",
}: {
  items: GridPhoto[];
  t: TFunction;
  /** Alt text base for photos that carry no tripTitle of their own (trip or memory title). */
  altTitle?: string;
  coverThumbUrl?: string | null;
  /** The grid is the first thing on the page: load its first rows at once, not lazily. */
  atTop?: boolean;
  /** How many photos of the same page stand before this grid. */
  from?: number;
  /** How many stand in a row, as classes. */
  most?: string;
}) {
  const altOf = ({ tripTitle = altTitle, hearts = [] }: GridPhoto, n: number) => {
    const photo = t("media.alt", { title: tripTitle, n });
    return hearts.length > 0 ? t("hearts.alt", { photo, names: hearts.map(({ name }) => name).join(" & ") }) : photo;
  };
  return (
    <Stagger className={`photo-grid gap-3 ${most}`}>
      {items.map((m, i) => (
        <PrintTile
          key={m.id}
          media={m}
          index={i}
          eager={atTop && from + i < FIRST_ROWS}
          alt={altOf(m, from + i + 1)}
          hearts={m.hearts?.length}
          badge={coverThumbUrl && m.thumbUrl === coverThumbUrl ? t("media.cover.badge") : undefined}
        />
      ))}
    </Stagger>
  );
}

/** Small print for trip rows. Decorative: the trip title is already in the link. */
export function CoverThumb({ url, className = "" }: { url: string; className?: string }) {
  return (
    <span className={`print block shrink-0 ${className}`}>
      <span className="print-frame block h-full w-full">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="" width={160} height={160} loading="lazy" decoding="async" className="block h-full w-full object-cover" />
      </span>
    </span>
  );
}
