"use client";

import { useEffect, useRef } from "react";

/** A heading with buttons below it that disappear when they are used (a list one takes things out of).
 *  Without this the focus would be lost with the button, and a screen reader would say nothing. Here it
 *  goes to the heading, which reads out the new state. */
export function KeepFocus({ heading, className, children }: {
  /** Should say how things are now, for example "Memories it may use (3 of 20)". */
  heading: string;
  className?: string;
  children: React.ReactNode;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  const used = useRef(false);
  useEffect(() => {
    if (!used.current || document.activeElement !== document.body) return;
    used.current = false;
    title.current?.focus();
  });
  return (
    <div className={className} onSubmit={() => (used.current = true)}>
      <h3 ref={title} tabIndex={-1} className="font-semibold">
        {heading}
      </h3>
      {children}
    </div>
  );
}
