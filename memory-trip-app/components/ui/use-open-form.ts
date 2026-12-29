"use client";

import { useRef, useState } from "react";
import { hasUnsaved } from "@/features/common/form-values";

/** For a list in which one form at a time is open (`<FormFrame keep>`). A tap somewhere else does not close a form
 *  that holds something unsaved: it stays, says so, and gets the focus. */
export function useOpenForm<T>(initial: T | null | (() => T | null) = null) {
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(initial);
  const [unsaved, setUnsaved] = useState(false);

  /** Null closes the form, whatever is in it. */
  const show = (next: T | null) => {
    setOpen(() => next);
    setUnsaved(false);
  };
  /** False if the form that is open has to stay. */
  const switchTo = (next: T | null): boolean => {
    const form = list.current?.querySelector<HTMLFormElement>("form[data-keep]");
    if (form && hasUnsaved(form)) {
      setUnsaved(true);
      form.querySelector<HTMLElement>("input:not([type=hidden])")?.focus();
      return false;
    }
    show(next);
    return true;
  };
  return { list, open, unsaved, show, switchTo };
}
