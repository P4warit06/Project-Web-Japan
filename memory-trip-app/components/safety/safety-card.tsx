import { helplinesIn, type Helpline } from "@/lib/security/helplines";
import type { TFunction } from "@/lib/i18n";
import { buttonClass } from "@/components/ui/button";

function CallButton({ line, main, t }: { line: Helpline; main?: boolean; t: TFunction }) {
  return (
    <a href={`tel:${line.phone}`} className={buttonClass(main ? "primary" : "secondary")}>
      {t("chat.safety.call", { phone: line.phone, line: t(`chat.line.${line.key}`) })}
    </a>
  );
}

/** The fixed safety message (lib/security/crisis.ts), set apart from everything around it. The most important number
 *  comes before the text, so on a small phone it is on screen without scrolling. */
export function SafetyCard({ content, t }: { content: string; t: TFunction }) {
  const [first, ...rest] = helplinesIn(content);
  return (
    <div className="rounded-[var(--radius-sheet)] border-2 border-accent bg-surface p-5">
      <p className="text-lg font-semibold">{t("chat.safety.title")}</p>
      {first && (
        <p className="mt-2 mb-4">
          <CallButton line={first} main t={t} />
        </p>
      )}
      <p className="user-text">{content}</p>
      {rest.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {rest.map((line) => (
            <li key={line.key}>
              <CallButton line={line} t={t} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
