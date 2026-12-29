import { rotatedRect, sketch } from "@/components/art/sketch";

/** A box drawn with a pencil, and the tick somebody makes in it. The tick has the colour of the trip. */
export function PackingTick({ packed, seed }: { packed: boolean; seed: number }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false" className="size-8 shrink-0 overflow-visible">
      <path
        d={sketch(rotatedRect(15, 17, 20, 20, (seed % 5) - 2), seed, { closed: true, wobble: 0.6 })}
        className={`doodle ${packed ? "opacity-50" : ""}`}
        style={{ strokeWidth: 1.5 }}
      />
      <path
        d="M8 16.5 Q11.5 20 14 24.5 Q19 12.5 29 4.5"
        pathLength={1}
        strokeDasharray="1 2"
        strokeDashoffset={packed ? 0 : 1.2}
        className="fill-none stroke-[var(--line)] stroke-[3.5] transition-[stroke-dashoffset] duration-200 [stroke-linecap:round] [stroke-linejoin:round] motion-reduce:transition-none"
      />
    </svg>
  );
}
