"use client";

import type { MediaWithTrip } from "@/features/media/types";
import { tryTranslate } from "@/lib/i18n";
import { lineStyle } from "@/components/format";
import { useT } from "@/components/i18n/locale-provider";
import { HeartButton, useHeart } from "@/components/ui/heart-button";
import type { SaveAction } from "@/components/ui/use-save";

/** On the page of a photo: one's own heart, and whether the other one loves it too. `me`: the id of who looks at it. */
export function PhotoHeart({ photo: { id, tripId, hearts }, me, action }: { photo: Pick<MediaWithTrip, "id" | "tripId" | "hearts">; me: string; action: SaveAction }) {
  const t = useT();
  const heart = useHeart(action, hearts.some((person) => person.id === me));
  const other = hearts.find((person) => person.id !== me);
  return (
    <div className="mt-4" style={lineStyle(tripId)}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <HeartButton heart={heart} name="photo" ids={[id]} label={t("hearts.love")} />
        {other && <p className="[overflow-wrap:anywhere]">{heart.isOn ? t("hearts.both") : t("hearts.theirs", { name: other.name })}</p>}
      </div>
      {heart.error && (
        <p role="alert" className="mt-2 font-medium text-danger">
          {tryTranslate(t, heart.error)}
        </p>
      )}
    </div>
  );
}
