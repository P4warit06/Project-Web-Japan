import { PackingList } from "@/components/planner/packing-list";
import { PlannerFrame } from "@/components/planner/planner-frame";
import {
  addPackingItemsAction,
  addStarterListAction,
  deletePackingItemAction,
  setPackedAction,
  updatePackingItemAction,
} from "../actions";
import { getPackingList, getTrip } from "../data";
import { NotFound, useTitle, useView } from "../view";

export function PackingPage({ tripId }: { tripId: string }) {
  const { t, s } = useView();
  useTitle(t("planner.packing"));
  const [trip, list] = [getTrip(s, tripId), getPackingList(s, tripId)];
  if (!trip || !list) return <NotFound />;
  return (
    <PlannerFrame trip={trip} t={t}>
      <PackingList
        tripId={tripId}
        list={list}
        actions={{
          add: addPackingItemsAction,
          addStarter: addStarterListAction,
          setPacked: setPackedAction,
          update: updatePackingItemAction,
          remove: deletePackingItemAction,
        }}
      />
    </PlannerFrame>
  );
}
