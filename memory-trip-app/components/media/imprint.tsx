import { filmDate } from "@/components/format";

/** The date a film camera burns into its prints. Nothing if nobody knows it. */
export function Imprint({ takenAt }: { takenAt: string | null }) {
  return (
    takenAt && (
      <span className="imprint" aria-hidden="true">
        {filmDate(takenAt)}
      </span>
    )
  );
}
