import type { MemorySide } from "@/features/memories/types";
import type { TFunction } from "@/lib/i18n";
import { HeartIcon } from "@/components/ui/icons";

/** The name of the one who added something to a memory, with their heart if they gave one. */
export function SideName({ side, t }: { side: MemorySide; t: TFunction }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {side.heart && <HeartIcon className="size-[1.15em] shrink-0 fill-[var(--line)] text-[var(--line)]" />}
      {side.content ? t("side.of", { name: side.name }) : side.name}
      {side.heart && <span className="sr-only">: {t("side.heart")}</span>}
    </span>
  );
}

/** Set like the memory itself: neither of the two is a comment on the other. */
export function SideText({ text }: { text: string }) {
  return (
    <p className="voice user-text mt-2 text-[1.0625rem]" style={{ lineHeight: 1.95 }}>
      {text}
    </p>
  );
}
