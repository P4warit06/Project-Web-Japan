"use client";

import { buttonClass } from "./button";

/** Closes a form. Its address is the page without a form, for when the JavaScript has not loaded. */
export function CloseLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <a
      href="?"
      className={buttonClass("secondary")}
      onClick={(event) => {
        event.preventDefault();
        onClick();
      }}
    >
      {label}
    </a>
  );
}
