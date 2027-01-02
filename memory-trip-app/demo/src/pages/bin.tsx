import { BINNED } from "@/features/bin/urls";
import { BinList } from "@/components/bin/bin-list";
import { BinnedNote } from "@/components/bin/binned-note";
import { PageHeader } from "@/components/ui/page-header";
import { bringBackAction, deleteForGoodAction, emptyBinAction } from "../actions";
import { getBinEntry, listBin } from "../bin";
import { useLocation } from "../router";
import { useTitle, useView } from "../view";

const now = () => new Date().toISOString();

export function BinPage() {
  const { t, s } = useView();
  useTitle(t("bin.title"));
  return (
    <>
      <PageHeader title={t("bin.title")} back={{ href: "/settings", label: t("nav.settings") }}>
        <p className="mt-2 max-w-[36rem] text-soft">{t("bin.hint")}</p>
      </PageHeader>
      <BinList
        entries={listBin(s, now())}
        isFirstPage
        actions={{ bringBack: bringBackAction, deleteForGood: deleteForGoodAction, empty: emptyBinAction }}
      />
    </>
  );
}

/** At the top of every page that a deletion leads to. */
export function Binned() {
  const { s } = useView();
  const id = useLocation().query.get(BINNED);
  return id ? <BinnedNote key={id} entry={getBinEntry(s, id, now())} action={bringBackAction} /> : null;
}
