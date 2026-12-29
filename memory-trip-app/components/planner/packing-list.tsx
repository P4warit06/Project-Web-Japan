"use client";

import { useEffect, useOptimistic, useRef, useState } from "react";
import { STARTER_KEYS, type PackingItemDTO, type PackingListDTO } from "@/features/packing/types";
import { tryTranslate } from "@/lib/i18n";
import { lineStyle } from "@/components/format";
import { useT } from "@/components/i18n/locale-provider";
import { buttonClass } from "@/components/ui/button";
import { PackingAdd } from "./packing-add";
import { PackingLine, UnsavedLine, type PackingLineActions } from "./packing-line";
import { firstError, useSave, type SaveAction } from "./use-save";

export type PackingActions = PackingLineActions & { add: SaveAction; addStarter: SaveAction };

type ShownItem = PackingItemDTO & { unsaved?: boolean };
/** What somebody has just done and the server has not confirmed yet. */
type Change =
  | { type: "tick"; id: string; packed: boolean }
  | { type: "add"; names: string[]; tripId: string; carrierId: string | null };

function withChange(items: ShownItem[], change: Change): ShownItem[] {
  if (change.type === "tick") {
    return items.map((item) => (item.id === change.id ? { ...item, packed: change.packed } : item));
  }
  const { names, tripId, carrierId } = change;
  const added = names.map((name, i) => ({ id: `unsaved-${items.length + i}`, tripId, name, carrierId, packed: false, unsaved: true }));
  return [...items, ...added];
}

/** From here on the box to write in is too far down to be seen together with the top. */
const LONG_LIST = 8;

/** The packing list of a trip: one line for each thing, and an empty one at the end to go on writing. */
export function PackingList({
  tripId,
  list: { items, people },
  actions,
}: {
  tripId: string;
  list: PackingListDTO;
  actions: PackingActions;
}) {
  const t = useT();
  const [shown, showChange] = useOptimistic<ShownItem[], Change>(items, withChange);
  const [openId, setOpenId] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);

  // Deleting a line takes the focus with it, and so does the button that fills the list. The heading then says
  // how things are now.
  const lostFocus = useRef(false);
  const toHeading = () => {
    lostFocus.current = true;
  };
  useEffect(() => {
    if (!lostFocus.current) return;
    lostFocus.current = false;
    heading.current?.focus();
  }, [items]);

  const total = shown.length;
  const packed = shown.filter((item) => item.packed).length;
  return (
    <div style={lineStyle(tripId)}>
      {total > 0 && (
        <>
          <div className="flex min-h-11 items-center justify-between gap-3 border-b-2 border-ink pb-1">
            <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold tabular-nums">
              {packed === total ? t("packing.progress.all", { total }) : t("packing.progress", { packed, total })}
            </h2>
            {total > LONG_LIST && (
              <button type="button" onClick={() => input.current?.focus()} className={buttonClass("ghost", "-mr-2 shrink-0")}>
                {t("packing.add.jump")}
              </button>
            )}
          </div>
          <ul className="mb-7">
            {shown.map((item, index) =>
              item.unsaved ? (
                <UnsavedLine key={item.id} name={item.name} index={index} />
              ) : (
                <PackingLine
                  key={item.id}
                  item={item}
                  index={index}
                  people={people}
                  actions={actions}
                  isOpen={openId === item.id}
                  onOpen={(open) => setOpenId(open ? item.id : null)}
                  onTick={(next) => showChange({ type: "tick", id: item.id, packed: next })}
                  onDeleted={toHeading}
                />
              ),
            )}
          </ul>
        </>
      )}
      <PackingAdd
        tripId={tripId}
        people={people}
        action={actions.add}
        onAdd={(names, carrierId) => showChange({ type: "add", names, tripId, carrierId })}
        input={input}
      />
      {total === 0 && <StarterList tripId={tripId} action={actions.addStarter} heading={heading} onSaved={toHeading} />}
    </div>
  );
}

/** For an empty list: what most people need in Japan, to read first and then to add with one tap. */
function StarterList({
  tripId,
  action,
  heading,
  onSaved,
}: {
  tripId: string;
  action: SaveAction;
  heading: React.RefObject<HTMLHeadingElement | null>;
  onSaved: () => void;
}) {
  const t = useT();
  const { state, pending, form } = useSave(action, { onSaved });
  const error = firstError(state);
  return (
    <section aria-labelledby="packing-empty" className="mt-9 border-t border-rule pt-6">
      <h2 ref={heading} tabIndex={-1} id="packing-empty" className="voice text-xl font-semibold">
        {t("packing.empty.title")}
      </h2>
      <p className="mt-1 max-w-[34rem] text-soft">{t("packing.empty.body")}</p>
      <ul className="voice my-4 list-disc pl-5 sm:columns-2">
        {STARTER_KEYS.map((key) => (
          <li key={key} className="break-inside-avoid py-0.5 pr-4">
            {t(`packing.starter.${key}`)}
          </li>
        ))}
      </ul>
      <form {...form}>
        <input type="hidden" name="tripId" value={tripId} />
        <button type="submit" className={buttonClass("secondary")} aria-disabled={pending}>
          {pending ? t("common.saving") : t("packing.empty.button", { count: STARTER_KEYS.length })}
        </button>
        {error && !pending && (
          <p role="alert" className="mt-2 font-medium text-danger">
            {tryTranslate(t, error)}
          </p>
        )}
      </form>
    </section>
  );
}
