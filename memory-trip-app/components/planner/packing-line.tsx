"use client";

import { useId, useRef } from "react";
import type { Person } from "@/features/auth/types";
import { MAX_PACKING_NAME, type PackingItemDTO } from "@/features/packing/types";
import { tryTranslate } from "@/lib/i18n";
import { useT } from "@/components/i18n/locale-provider";
import { buttonClass } from "@/components/ui/button";
import { FormFrame, TextField, useFieldError } from "@/components/ui/fields";
import { DeleteLine } from "./delete-line";
import { PackingTick } from "./packing-tick";
import { PersonField } from "./person-field";
import { firstError, useSave, type SaveAction } from "@/components/ui/use-save";

export type PackingLineActions = { setPacked: SaveAction; update: SaveAction; remove: SaveAction };

type Props = {
  item: PackingItemDTO;
  /** Its place in the list; no two boxes in a row are drawn alike. */
  index: number;
  people: Person[];
  actions: PackingLineActions;
};

const nameClass = "voice min-w-0 text-lg leading-snug [overflow-wrap:anywhere]";
const rowClass = "flex min-h-14 w-full items-center gap-3 py-2 text-left";

/** Just written down and still on its way to the server, so there is nothing to tick yet. */
export function UnsavedLine({ name, index }: { name: string; index: number }) {
  return (
    <li className={`${rowClass} border-b border-rule text-soft`}>
      <PackingTick packed={false} seed={index} />
      <span className={nameClass}>{name}</span>
    </li>
  );
}

export function PackingLine({
  item,
  index,
  people,
  actions,
  isOpen,
  unsaved,
  onOpen,
  onClose,
  onTick,
  onDeleted,
}: Props & {
  /** Its name and person are being changed. */
  isOpen: boolean;
  /** Somebody has tried to go on without saving. */
  unsaved: boolean;
  onOpen: (open: boolean) => void;
  onClose: () => void;
  /** Shows the tick at once, until the server has answered. */
  onTick: (packed: boolean) => void;
  onDeleted: () => void;
}) {
  const t = useT();
  const change = useRef<HTMLButtonElement>(null);
  const editorId = useId();
  const tick = useSave(actions.setPacked, { queue: true, whileSaving: (form) => onTick(form.get("packed") === "true") });
  const error = firstError(tick.state);
  const carrier = people.length > 1 ? people.find((person) => person.id === item.carrierId) : undefined;
  const close = () => {
    change.current?.focus();
    onClose();
  };

  return (
    <li className="border-b border-rule">
      <div className="flex items-stretch">
        <form {...tick.form} className="min-w-0 flex-1">
          <input type="hidden" name="id" value={item.id} />
          {/* What it should become, not "the other way round": the other person may be ticking too. */}
          <input type="hidden" name="packed" value={String(!item.packed)} />
          <button type="submit" role="checkbox" aria-checked={item.packed} className={`${rowClass} cursor-pointer`}>
            <PackingTick packed={item.packed} seed={index} />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              <span className={`block ${nameClass} ${item.packed ? "text-soft" : ""}`}>{item.name}</span>
              {carrier && (
                <span className="block text-[0.9375rem] leading-snug text-soft">
                  <span className="sr-only">{t("packing.who")}: </span>
                  {carrier.name}
                </span>
              )}
            </span>
          </button>
        </form>
        <button
          ref={change}
          type="button"
          aria-expanded={isOpen}
          aria-controls={isOpen ? editorId : undefined}
          aria-label={`${t("common.edit")}: ${item.name}`}
          onClick={() => onOpen(!isOpen)}
          className="-mr-2 shrink-0 cursor-pointer px-3 text-[0.9375rem] text-accent hover:bg-surface-2"
        >
          {t("common.edit")}
        </button>
      </div>
      {error && !tick.pending && (
        <p role="alert" className="pb-3 font-medium text-danger">
          {tryTranslate(t, error)}
        </p>
      )}
      {isOpen && (
        <div id={editorId} className="pt-2 pb-5" onKeyDown={(e) => e.key === "Escape" && close()}>
          <LineEditor item={item} people={people} actions={actions} unsaved={unsaved} onClose={close} onDeleted={onDeleted} />
        </div>
      )}
    </li>
  );
}

function LineEditor({
  item,
  people,
  actions,
  unsaved,
  onClose,
  onDeleted,
}: Omit<Props, "index"> & { unsaved: boolean; onClose: () => void; onDeleted: () => void }) {
  const t = useT();
  const update = useSave(actions.update, { onSaved: onClose });
  const err = useFieldError(update.state);
  // Somebody who is alone in the book is not asked who takes it, and nothing about that changes.
  const was: Record<string, string> = people.length > 1 ? { name: item.name, carrierId: item.carrierId ?? "" } : { name: item.name };
  return (
    <>
      <FormFrame {...update.form} state={update.state} was={was} keep unsaved={unsaved}>
        <input type="hidden" name="id" value={item.id} />
        <TextField name="name" label={t("packing.field.name")} defaultValue={item.name} maxLength={MAX_PACKING_NAME} error={err("name")} />
        <PersonField name="carrierId" label={t("packing.who")} people={people} personId={item.carrierId} />
        <div className="flex flex-wrap gap-3">
          <button type="submit" className={buttonClass("primary")} aria-disabled={update.pending}>
            {update.pending ? t("common.saving") : t("packing.save")}
          </button>
          <button type="button" className={buttonClass("secondary")} onClick={onClose}>
            {t("common.cancel")}
          </button>
        </div>
      </FormFrame>
      <DeleteLine id={item.id} action={actions.remove} onDeleted={onDeleted} />
    </>
  );
}
