"use client";

import { useRef, useState } from "react";
import { MAX_SIDE_LENGTH, type MemorySide } from "@/features/memories/types";
import { tryTranslate } from "@/lib/i18n";
import { useT } from "@/components/i18n/locale-provider";
import { HeartIcon } from "@/components/ui/icons";
import { SubmitButton } from "@/components/ui/submit-button";
import { firstError, useRefocus, useSave, type SaveAction } from "@/components/ui/use-save";
import { SideText } from "./side-parts";

/** One's own side: a heart with one tap, and room for one's own words. */
export function MySide({ memoryId, side, save, setHeart }: { memoryId: string; side?: MemorySide; save: SaveAction; setHeart: SaveAction }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const refocus = useRefocus(opener);
  const close = () => {
    setOpen(false);
    refocus();
  };
  const heart = useSave(setHeart);
  const words = useSave(save, { onSaved: close });
  const hasHeart = heart.pending !== Boolean(side?.heart); // changes at the tap, and back if saving fails
  const error = (heart.pending ? undefined : firstError(heart.state)) ?? (words.pending ? undefined : firstError(words.state));
  const text = side?.content ?? "";

  return (
    <section>
      {text && !open && (
        <div className="mb-4">
          <h2 className="font-semibold">{t("side.yours")}</h2>
          <SideText text={text} />
        </div>
      )}
      {open && (
        <form {...words.form} className="mb-4 flex flex-col gap-1.5">
          <input type="hidden" name="id" value={memoryId} />
          <label htmlFor="side" className="font-semibold">
            {t("side.yours")}
          </label>
          <p id="side-hint" className="text-[0.9375rem] text-soft">
            {t(text ? "side.hintChange" : "side.hint")}
          </p>
          <textarea
            id="side"
            name="content"
            rows={6}
            maxLength={MAX_SIDE_LENGTH}
            defaultValue={text}
            autoFocus
            aria-describedby="side-hint"
            className="control voice"
          />
          <div className="mt-1.5 flex flex-wrap gap-3">
            <SubmitButton label={t("side.save")} pendingLabel={t("common.saving")} pending={words.pending} />
            <button type="button" className="btn btn-ghost" onClick={close}>
              {t("common.cancel")}
            </button>
          </div>
        </form>
      )}
      <div className="flex flex-wrap gap-3">
        <form {...heart.form}>
          <input type="hidden" name="id" value={memoryId} />
          <input type="hidden" name="on" value={String(!side?.heart)} />
          <button type="submit" aria-pressed={hasHeart} className="btn btn-secondary">
            <HeartIcon className={`h-5 w-5 ${hasHeart ? "fill-[var(--line)] text-[var(--line)]" : ""}`} />
            {t("side.heart")}
          </button>
        </form>
        {!open && (
          <button ref={opener} type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>
            {t(text ? "side.change" : "side.write")}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 font-medium text-danger">
          {tryTranslate(t, error)}
        </p>
      )}
    </section>
  );
}
