import type { ChatMessageDTO } from "@/features/chat/types";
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

/** The fixed safety message, set apart from the bot's lines. The most important number comes
 *  before the text, so on a small phone it is on screen without scrolling. */
function SafetyCard({ content, t }: { content: string; t: TFunction }) {
  const [first, ...rest] = helplinesIn(content);
  return (
    <li className="scroll-mt-4 rounded-[var(--radius-sheet)] border-2 border-accent bg-surface p-5 lg:scroll-mt-[calc(var(--nav-h)+1.5rem)]">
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
    </li>
  );
}

/** A conversation as a written page: your words in the book's serif, like everywhere else in the
 *  app, and the program's words in the plain interface type. You can tell who wrote what by the
 *  letters themselves, and the names are there for screen readers. */
export function ChatMessages({ messages, t }: { messages: ChatMessageDTO[]; t: TFunction }) {
  return (
    <ol className="flex flex-col gap-5">
      {messages.map((m) => {
        if (m.role === "system") return <SafetyCard key={m.id} content={m.content} t={t} />;
        const mine = m.role === "user";
        return (
          <li key={m.id} className={mine ? "max-w-[85%] self-end" : "max-w-[92%]"}>
            <span className={mine ? "sr-only" : "block text-sm font-medium text-soft"}>
              {t(mine ? "chat.you" : "chat.bot")}
            </span>
            <p
              className={
                mine
                  ? "voice user-text rounded-[var(--radius-sheet)] bg-surface-2 px-4 py-2.5 text-lg leading-[1.7]"
                  : "user-text"
              }
            >
              {m.content}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
