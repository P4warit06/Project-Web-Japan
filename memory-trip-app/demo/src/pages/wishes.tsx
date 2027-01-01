import { tripForWish } from "@/features/dashboard/days";
import { LinkButton } from "@/components/ui/button";
import { ConfirmDelete } from "@/components/ui/confirm-delete";
import { PlusIcon } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/page-header";
import { PlaceForm } from "@/components/place/place-form";
import { PlacesFrame } from "@/components/place/places-frame";
import { WishList } from "@/components/wish/wish-list";
import { createWishAction, deleteWishAction, setWishHeartAction, takeWishAction, updateWishAction } from "../actions";
import { DEMO_PEOPLE, getWish, listTrips, listWishes } from "../data";
import { useLocation } from "../router";
import { NotFound, today, useTitle, useView } from "../view";

const LIST = "/places/wishes";

export function WishesPage() {
  const { t, s } = useView();
  const wanted = useLocation().query.get("trip");
  useTitle(t("wishes.title"));
  const trips = listTrips(s);
  const from = trips.find(({ id }) => id === wanted);
  return (
    <PlacesFrame
      t={t}
      back={from && { href: `/trips/${from.id}`, label: from.title }}
      actions={
        <LinkButton href={`${LIST}/new`}>
          <PlusIcon className="h-5 w-5" />
          {t("wishes.new")}
        </LinkButton>
      }
    >
      <p className="mb-5 max-w-[36rem] text-soft">{t("wishes.hint")}</p>
      <WishList
        wishes={listWishes(s)}
        me={DEMO_PEOPLE[0].id}
        trips={trips}
        likelyTrip={(from ?? tripForWish(trips, today()))?.id}
        actions={{ setHeart: setWishHeartAction, take: takeWishAction }}
      />
    </PlacesFrame>
  );
}

export function NewWishPage() {
  const { t } = useView();
  useTitle(t("wishes.new"));
  return (
    <>
      <PageHeader title={t("wishes.new")} back={{ href: LIST, label: t("wishes.title") }} />
      <PlaceForm action={createWishAction} cancelHref={LIST} saveLabel={t("wishes.save")} />
    </>
  );
}

export function EditWishPage({ wishId }: { wishId: string }) {
  const { t, s } = useView();
  useTitle(t("wishes.edit"));
  const wish = getWish(s, wishId);
  if (!wish) return <NotFound />;
  return (
    <>
      <PageHeader title={t("wishes.edit")} back={{ href: LIST, label: t("wishes.title") }} />
      <PlaceForm action={updateWishAction} place={wish} cancelHref={LIST} saveLabel={t("wishes.save")} />
      <div className="mt-10 border-t border-rule pt-6">
        <ConfirmDelete
          action={deleteWishAction}
          id={wish.id}
          triggerLabel={t("wishes.delete")}
          title={t("wishes.delete.title")}
          body={t("wishes.delete.body", { name: wish.name })}
          confirmLabel={t("wishes.delete.confirm")}
          pendingLabel={t("common.deleting")}
          cancelLabel={t("common.cancel")}
        />
      </div>
    </>
  );
}
