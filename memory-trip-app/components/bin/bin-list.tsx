"use client";

import { useRef, useState } from "react";
import type { BinEntryDTO } from "@/features/bin/types";
import { binName } from "@/components/format";
import { useLocale, useT } from "@/components/i18n/locale-provider";
import { buttonClass } from "@/components/ui/button";
import { ConfirmSheet } from "@/components/ui/confirm-sheet";
import { EmptyState } from "@/components/ui/empty-state";
import { FocusedText } from "@/components/ui/focused-text";
import { useRefocus, useSave, type SaveAction } from "@/components/ui/use-save";
import { BinLine } from "./bin-line";
import { BackAgain, type BringBackAction } from "./bring-back";

export type BinActions = { bringBack: BringBackAction; deleteForGood: SaveAction; empty: SaveAction };

/** What has become of a line on this page. "missing": the other one was faster. */
export type Fate = "back" | "gone" | "missing";

export function BinList({
  entries,
  isFirstPage,
  actions,
  children,
}: {
  entries: BinEntryDTO[];
  isFirstPage: boolean;
  actions: BinActions;
  /** The way to the other pages. */
  children?: React.ReactNode;
}) {
  const t = useT();
  // Every line keeps its place, and a sentence takes it over. Otherwise the next line would move under the finger.
  const [order] = useState(() => entries.map(({ id }) => id));
  const [fates, setFates] = useState<Record<string, { entry: BinEntryDTO; fate: Fate }>>({});

  const left = new Map(entries.map((entry) => [entry.id, entry]));
  const addedSince = entries.filter(({ id }) => !order.includes(id)).map(({ id }) => id);
  const lines = [...addedSince, ...order].map((id) => {
    const entry = left.get(id);
    if (fates[id]) return <FateOf key={id} {...fates[id]} />;
    if (!entry) return null; // it went together with its trip
    return <BinLine key={id} entry={entry} actions={actions} onFate={(fate) => setFates((before) => ({ ...before, [id]: { entry, fate } }))} />;
  });

  const [asked, setAsked] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  const refocus = useRefocus(content);
  const emptying = useSave(actions.empty, {
    onSaved: () => {
      setAsked(false);
      refocus();
    },
  });

  return (
    <>
      <div ref={content} tabIndex={-1} className="flex flex-col gap-6">
        {lines.some(Boolean) && <ul className="border-t border-rule">{lines}</ul>}
        {isFirstPage && entries.length === 0 && <EmptyState title={t("bin.empty.title")} body={t("bin.empty.body")} />}
      </div>
      {children}
      {isFirstPage && (
        <>
          {entries.length > 0 && (
            <button type="button" aria-haspopup="dialog" className={buttonClass("quiet-danger", "mt-10")} onClick={() => setAsked(true)}>
              {t("bin.clear")}
            </button>
          )}
          <ConfirmSheet
            open={asked}
            onClose={() => setAsked(false)}
            title={t("bin.clear.title")}
            confirmLabel={entries.length > 0 ? t("bin.clear.confirm") : undefined}
            saving={emptying}
            // What the other one deletes from now on is not meant.
            fields={entries.length > 0 && <input type="hidden" name="until" value={entries[0].deletedAt} />}
          >
            {t("bin.clear.body")}
          </ConfirmSheet>
        </>
      )}
    </>
  );
}

/** Stands where the line was. */
function FateOf({ entry, fate }: { entry: BinEntryDTO; fate: Fate }) {
  const t = useT();
  const locale = useLocale();
  return (
    <li className="border-b border-rule py-4">
      {fate === "back" ? (
        <BackAgain entry={entry} />
      ) : (
        <FocusedText className="[overflow-wrap:anywhere]">{t(`bin.done.${fate}`, { what: binName(t, entry, locale) })}</FocusedText>
      )}
    </li>
  );
}
