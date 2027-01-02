"use client";

import { useT } from "@/components/i18n/locale-provider";
import { Uploader } from "./uploader";

/** For photos of a trip, and for those of one memory. */
export function PhotoUploader({ tripId, memoryId }: { tripId: string; memoryId?: string }) {
  const t = useT();
  return (
    <Uploader
      kind="photo"
      fields={{ tripId, ...(memoryId && { memoryId }) }}
      label={t("media.add")}
      hint={t("media.hint")}
      added={(count) => t(count === 1 ? "media.added.one" : "media.added.other", { count })}
    />
  );
}
