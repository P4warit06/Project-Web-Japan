"use client";

import { useEffect } from "react";

/** Goes to the part of the page that the address names behind "#", also with the focus if it can have it (`tabIndex`).
 *  Next.js looks for it only once, and often the page still says "Loading…" at that moment. */
export function ToAnchor() {
  useEffect(() => {
    const target = document.getElementById(window.location.hash.slice(1));
    if (window.scrollY === 0) target?.scrollIntoView(); // who has already moved the page stays where they are
    target?.focus({ preventScroll: true });
  }, []);
  return null;
}
