import type { Metadata } from "next";
import { requireMember } from "@/features/auth/dal";
import { idInAddress } from "@/features/common/form";
import { tripForWish } from "@/features/dashboard/days";
import { listTripChoices } from "@/features/trips/service";
import { setWishHeartAction, takeWishAction } from "@/features/wishes/actions";
import { listWishes } from "@/features/wishes/service";
import { getT } from "@/lib/i18n/server";
import { getToday } from "@/lib/today";
import { LinkButton } from "@/components/ui/button";
import { PlusIcon } from "@/components/ui/icons";
import { RefreshOnReturn } from "@/components/ui/refresh-on-return";
import { PlacesFrame } from "@/components/place/places-frame";
import { WishList } from "@/components/wish/wish-list";

type Props = { searchParams: Promise<{ trip?: string | string[]; take?: string | string[] }> };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("wishes.title") };
}

export default async function WishesPage({ searchParams }: Props) {
  const { trip, take } = await searchParams;
  const wanted = idInAddress(trip);
  const [{ t }, me, wishes, trips, today] = await Promise.all([
    getT(),
    requireMember(),
    listWishes(),
    listTripChoices(wanted),
    getToday(),
  ]);
  const from = trips.find(({ id }) => id === wanted);
  return (
    <PlacesFrame
      t={t}
      back={from && { href: `/trips/${from.id}`, label: from.title }}
      actions={
        <LinkButton href="/places/wishes/new">
          <PlusIcon className="h-5 w-5" />
          {t("wishes.new")}
        </LinkButton>
      }
    >
      <RefreshOnReturn />
      <p className="mb-5 max-w-[36rem] text-soft">{t("wishes.hint")}</p>
      <WishList
        wishes={wishes}
        me={me.id}
        trips={trips.map(({ id, title }) => ({ id, title }))}
        likelyTrip={(from ?? tripForWish(trips, today))?.id}
        taking={idInAddress(take)}
        actions={{ setHeart: setWishHeartAction, take: takeWishAction }}
      />
    </PlacesFrame>
  );
}
