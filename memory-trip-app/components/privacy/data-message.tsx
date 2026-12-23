"use client";

import { useSearchParams } from "next/navigation";
import { useT } from "@/components/i18n/locale-provider";
import { DATA_MESSAGES } from "@/features/privacy/types";

/** What came of a download or a deletion that did not happen (/settings?data=…). */
export function DataMessage() {
  const t = useT();
  const given = useSearchParams().get("data");
  const message = DATA_MESSAGES.find((known) => known === given);
  if (!message) return null;
  return (
    <p role="alert" className="note mb-5 max-w-[36rem]">
      {t(`data.message.${message}`)}
    </p>
  );
}
