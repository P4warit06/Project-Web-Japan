"use client";

import { useEffect, useId, useRef } from "react";

/** A question in front of the page; on a phone it comes from the lower edge. While it is closed it stays in the page, so
 *  nothing typed in it gets lost. The browser takes care of the focus: into it, and back to the button behind it. */
export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (open) ref.current?.showModal();
    else ref.current?.close();
  }, [open]);
  return (
    <dialog ref={ref} className="sheet" aria-labelledby={titleId} onClose={onClose}>
      <h2 id={titleId} className="voice mb-4 text-xl font-semibold">
        {title}
      </h2>
      {children}
    </dialog>
  );
}
