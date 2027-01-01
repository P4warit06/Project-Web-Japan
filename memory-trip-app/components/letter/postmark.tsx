import type { LetterHead } from "@/features/letters/types";
import type { Locale } from "@/lib/i18n/config";
import { formatShortMonth } from "@/components/format";

/** The day of a letter as the round stamp of a Japanese post office: month, day and year between two bars. As long as
 *  the letter is closed, it is only the dashed outline of the place for the stamp. Once it can be opened, it is the one
 *  thing in colour. The words beside it say all of this too. */
export function Postmark({
  letter: { day, isMine, isReady, isOpened },
  locale,
  className = "h-[4.25rem] w-[4.25rem]",
}: {
  letter: LetterHead;
  locale: Locale;
  className?: string;
}) {
  const canOpen = isReady && !isOpened && !isMine;
  const isStamped = isOpened || canOpen;
  return (
    <svg
      viewBox="0 0 72 72"
      aria-hidden="true"
      focusable="false"
      fill="currentColor"
      textAnchor="middle"
      className={`shrink-0 font-sans ${canOpen ? "text-accent" : "text-soft"} ${className}`}
    >
      <circle cx="36" cy="36" r="34" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray={isStamped ? undefined : "4 4.9"} />
      <path d="M3.5 24.5h65M3.5 49.5h65" stroke="currentColor" strokeWidth="1.5" />
      <text x="36" y="19" fontSize="11" fontWeight="600">
        {formatShortMonth(day, locale)}
      </text>
      <text x="36" y="45" fontSize="23" fontWeight="600" className="font-display">
        {Number(day.slice(8))}
      </text>
      <text x="36" y="61.5" fontSize="11" fontWeight="600">
        {day.slice(0, 4)}
      </text>
    </svg>
  );
}
