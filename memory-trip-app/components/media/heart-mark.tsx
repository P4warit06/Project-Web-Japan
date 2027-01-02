import { HeartIcon } from "@/components/ui/icons";

/** In a corner of a photo: one heart, or two if both love it. In the colour of the trip, with an edge of paper around it,
 *  so that it can be seen on any photo. Whose hearts they are stands in the text of the photo. */
export function HeartMark({ count = 1, className }: { count?: number; className: string }) {
  return (
    <span className={`pointer-events-none flex ${className}`}>
      {Array.from({ length: count }, (_, i) => (
        <HeartIcon key={i} className="h-[1.375rem] w-[1.375rem] fill-[var(--line)] text-paper [paint-order:stroke] [stroke-width:5] not-first:-ml-2.5" />
      ))}
    </span>
  );
}
