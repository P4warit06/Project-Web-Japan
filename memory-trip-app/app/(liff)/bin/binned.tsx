import { bringBackAction } from "@/features/bin/actions";
import { getBinEntry } from "@/features/bin/service";
import { idInAddress } from "@/features/common/form";
import { BinnedNote } from "@/components/bin/binned-note";

/** At the top of every page that a deletion leads to. `id` stands in the address, behind `?binned=`. */
export async function Binned({ id }: { id: string | string[] | undefined }) {
  const entryId = idInAddress(id);
  if (!entryId) return null;
  return <BinnedNote key={entryId} entry={await getBinEntry(entryId)} action={bringBackAction} />;
}
