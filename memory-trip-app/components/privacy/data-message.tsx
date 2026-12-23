"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n/locale-provider";
import { DATA_MESSAGES } from "@/features/privacy/types";

const GOOD_NEWS: readonly string[] = ["asked", "kept", "taken-back"];

/** What came of the last action (/settings?data=…). The button that was tapped may be gone, so the
 *  message takes the focus: a screen reader reads it out, and on a phone it comes into view. */
export function DataMessage({ partner }: { partner: string }) {
  const t = useT();
  const given = useSearchParams().get("data");
  const message = DATA_MESSAGES.find((known) => known === given) ?? null;
  const [shown, setShown] = useState(message);
  if (message && message !== shown) setShown(message);
  const ref = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (!message) return;
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: "center" });
    // Out of the address, so that a reload does not say it again.
    window.history.replaceState(null, "", window.location.pathname + window.location.hash);
  }, [message]);

  // The next action, or a download that starts, makes the message old.
  useEffect(() => {
    const forget = () => setShown(null);
    document.addEventListener("submit", forget);
    return () => document.removeEventListener("submit", forget);
  }, []);

  if (!shown) return null;
  return (
    <p ref={ref} tabIndex={-1} role={GOOD_NEWS.includes(shown) ? "status" : "alert"} className="note mb-5 max-w-[36rem]">
      {t(`data.message.${shown}`, { partner })}
    </p>
  );
}
