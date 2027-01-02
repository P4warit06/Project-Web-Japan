"use client";

import { useSyncExternalStore } from "react";

/** A trip on the cover of a yearbook, with the way to its pages (the element with the id `partId`). Whether it is in the
 *  book, a box says that stands there and not here. On paper it appears only once this has looked: rather a trip missing
 *  on the cover than one there that somebody has left out. */
export function Station({ partId, style, name, children }: { partId: string; style: React.CSSProperties; name: string; children?: React.ReactNode }) {
  const part = () => document.getElementById(partId);
  const box = () => part()?.querySelector<HTMLInputElement>("[data-keep-trip]");
  const isKept = useSyncExternalStore(
    (changed) => {
      const seen = box();
      seen?.addEventListener("change", changed);
      return () => seen?.removeEventListener("change", changed);
    },
    () => box()?.checked,
    () => undefined,
  );
  return (
    <li className="book-stop book-station" data-kept={isKept} style={style}>
      {children}
      <a
        href={`#${partId}`}
        onClick={(event) => {
          // The same as without this, but the demo keeps its own address behind the "#".
          event.preventDefault();
          part()?.scrollIntoView();
          box()?.focus({ preventScroll: true });
        }}
        className="voice book-title"
      >
        {name}
      </a>
    </li>
  );
}
