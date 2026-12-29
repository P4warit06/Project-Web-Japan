"use client";

import { unstable_rethrow } from "next/navigation";
import { startTransition, useEffect } from "react";
import { refreshPageAction } from "@/features/common/actions";

/** Two people work on the same lists. Whoever comes back to the app sees what the other one has done meanwhile.
 *  (Not with `router.refresh()`: without a connection that loads the whole page anew, and what was typed is gone.) */
export function RefreshOnReturn() {
  useEffect(() => {
    const onChange = () => {
      if (document.visibilityState !== "visible") return;
      startTransition(() => refreshPageAction().catch((err: unknown) => unstable_rethrow(err))); // else: next time
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);
  return null;
}
