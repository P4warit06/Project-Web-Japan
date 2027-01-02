"use client";

import { useEffect, useRef } from "react";

/** A sentence that stands where a button was. The focus has gone together with the button and comes here, so a
 *  screen reader reads it out. */
export function FocusedText({
  scroll = true,
  className,
  children,
}: {
  /** False for a sentence at the top of a page: coming back to that page later must not move it away. */
  scroll?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const text = useRef<HTMLParagraphElement>(null);
  useEffect(() => text.current?.focus({ preventScroll: !scroll }), [scroll]);
  return (
    <p ref={text} tabIndex={-1} className={className}>
      {children}
    </p>
  );
}
