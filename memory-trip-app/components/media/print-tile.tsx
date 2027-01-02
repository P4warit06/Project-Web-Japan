"use client";

import Link from "next/link";
import { m } from "motion/react";
import { lineStyle } from "@/components/format";
import { itemVariants } from "@/components/motion/reveal";
import { HeartMark } from "./heart-mark";
import { Imprint } from "./imprint";
import type { MediaDTO } from "@/features/media/types";

/** One photo print in a grid. It lifts and turns a little under the pointer and presses in
 *  when tapped: motion that answers what the person does. Strings arrive translated. */
export function PrintTile({
  media,
  index,
  alt,
  eager,
  badge,
  hearts = 0,
}: {
  media: Pick<MediaDTO, "id" | "tripId" | "thumbUrl" | "fullUrl" | "width" | "height" | "takenAt">;
  index: number;
  alt: string;
  /** Load at once instead of when scrolled near: for photos visible from the start. */
  eager: boolean;
  /** Text of the "cover" badge, when this photo is the trip cover. */
  badge?: string;
  /** How many love it. */
  hearts?: number;
}) {
  const tilt = index % 2 === 0 ? -1.2 : 1.2;
  return (
    <m.li
      className="print"
      style={lineStyle(media.tripId)}
      variants={itemVariants}
      whileHover={{ y: -5, rotate: tilt, scale: 1.02 }}
      whileTap={{ scale: 0.97 }}
      transition={{ type: "spring", stiffness: 380, damping: 26 }}
    >
      <Link href={`/gallery/${media.id}`} className="print-frame block aspect-square">
        {/* plain <img>: photos need the session cookie, see Photo in photo.tsx */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={media.thumbUrl}
          alt={alt}
          width={media.width}
          height={media.height}
          loading={eager ? "eager" : "lazy"}
          // Before the scripts of the page, which would otherwise come first on a slow line.
          fetchPriority={eager ? "high" : undefined}
          decoding="async"
          className="block h-full w-full object-cover"
        />
        <Imprint takenAt={media.takenAt} />
        {hearts > 0 && <HeartMark count={hearts} className="absolute top-1.5 right-1.5" />}
      </Link>
      {badge && (
        <span className="pointer-events-none absolute top-0 left-0 bg-ink px-2 py-0.5 text-xs font-semibold text-paper">
          {badge}
        </span>
      )}
    </m.li>
  );
}
