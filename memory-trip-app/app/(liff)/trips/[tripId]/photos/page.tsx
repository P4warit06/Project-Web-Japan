import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { bringBackAction } from "@/features/bin/actions";
import { idInAddress } from "@/features/common/form";
import { deletePhotosAction, putIntoMemoryAction, setPhotoDayAction, setPhotoHeartsAction, writeMemoryWithAction } from "@/features/media/actions";
import { getTidy } from "@/features/media/service";
import { getTripHead } from "@/features/trips/service";
import { getT } from "@/lib/i18n/server";
import { getToday } from "@/lib/today";
import { readShow, tidyHref, TidyView } from "@/components/media/tidy-view";
import { Pager } from "@/components/ui/pager";

type Props = {
  params: Promise<{ tripId: string }>;
  searchParams: Promise<{ show?: string | string[]; cursor?: string | string[] }>;
};

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("tidy.title") };
}

export default async function TidyPage({ params, searchParams }: Props) {
  const [{ tripId }, query] = await Promise.all([params, searchParams]);
  const only = readShow(query.show);
  const cursor = idInAddress(query.cursor);
  const [{ t }, trip, tidy, today] = await Promise.all([getT(), getTripHead(tripId), getTidy(tripId, { only, cursor }), getToday()]);
  if (!trip) notFound();
  return (
    <>
      <TidyView
        trip={trip}
        tidy={tidy}
        only={only}
        today={today}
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
      <Pager
        basePath={tidyHref(trip.id, only)}
        nextCursor={tidy.nextCursor}
        hasCursor={Boolean(cursor)}
        moreLabel={t("common.loadMore")}
        firstLabel={t("common.backToNewest")}
      />
    </>
  );
}
