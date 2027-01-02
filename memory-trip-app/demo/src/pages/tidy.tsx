import { useMemo } from "react";
import { readShow, TidyView } from "@/components/media/tidy-view";
import { bringBackAction, deletePhotosAction, putIntoMemoryAction, setPhotoDayAction, setPhotoHeartsAction, writeMemoryWithAction } from "../actions";
import { getTidy, getTrip } from "../data";
import { useLocation } from "../router";
import { NotFound, today, useTitle, useView } from "../view";

export function TidyPage({ tripId }: { tripId: string }) {
  const { t, s } = useView();
  const only = readShow(useLocation().query.get("show"));
  useTitle(t("tidy.title"));
  const tidy = useMemo(() => getTidy(s, tripId, only), [s, tripId, only]);
  const trip = getTrip(s, tripId);
  if (!trip) return <NotFound />;
  return (
    <TidyView
      trip={trip}
      tidy={tidy}
      only={only}
      today={today()}
      actions={{
        putInto: putIntoMemoryAction,
        writeMemory: writeMemoryWithAction,
        setDay: setPhotoDayAction,
        setHearts: setPhotoHeartsAction,
        remove: deletePhotosAction,
        bringBack: bringBackAction,
      }}
      t={t}
    />
  );
}
