import type { MemoryDTO } from "@/features/memories/types";
import type { TFunction } from "@/lib/i18n";
import { lineStyle } from "@/components/format";
import type { SaveAction } from "@/components/ui/use-save";
import { MySide } from "./my-side";
import { SideName, SideText } from "./side-parts";

/** Below the memory, what the other one of the two adds to it. The one who wrote it has said everything above. */
export function MemorySides({
  memory,
  me,
  t,
  save,
  setHeart,
}: {
  memory: MemoryDTO;
  /** The id of the person who looks. */
  me: string;
  t: TFunction;
  save: SaveAction;
  setHeart: SaveAction;
}) {
  const theirs = memory.sides.filter((side) => side.userId !== me);
  const canAdd = memory.author?.id !== me;
  if (theirs.length === 0 && !canAdd) return null;
  return (
    <div className="mt-8 flex flex-col gap-8" style={lineStyle(memory.tripId)}>
      {theirs.map((side) => (
        <section key={side.userId}>
          <h2 className="font-semibold">
            <SideName side={side} t={t} />
          </h2>
          {side.content && <SideText text={side.content} />}
        </section>
      ))}
      {canAdd && <MySide memoryId={memory.id} side={memory.sides.find((side) => side.userId === me)} save={save} setHeart={setHeart} />}
    </div>
  );
}
