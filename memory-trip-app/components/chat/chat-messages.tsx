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

function MyLine({ content, t }: { content: string; t: TFunction }) {
  return (
    <li className="max-w-[85%] self-end">
      <span className="sr-only">{t("chat.you")}</span>
      <p className="voice user-text rounded-[var(--radius-sheet)] bg-surface-2 px-4 py-2.5 text-lg leading-[1.7]">
        {content}
      </p>
    </li>
  );
}

function BotLine({ content, unfinished, t }: { content: string; unfinished?: boolean; t: TFunction }) {
  return (
    <li className="max-w-[92%]" aria-hidden={unfinished}>
      <span className="block text-sm font-medium text-soft">{t("chat.bot")}</span>
      <p className="user-text">{content}</p>
    </li>
  );
}

/** A conversation as a written page: your words in the book's serif, like everywhere else in the
 *  app, and the program's words in the plain interface type. You can tell who wrote what by the
 *  letters themselves, and the names are there for screen readers. */
export function ChatMessages({
  messages,
  writing,
  t,
}: {
  messages: ChatMessageDTO[];
  /** The answer as far as it has been written. Hidden from screen readers: they get it once, finished. */
  writing?: string;
  t: TFunction;
}) {
  return (
    <ol className="flex flex-col gap-5">
      {messages.map(({ id, role, content }) => {
        if (role === "system") return <SafetyCard key={id} content={content} t={t} />;
        return role === "user" ? <MyLine key={id} content={content} t={t} /> : <BotLine key={id} content={content} t={t} />;
      })}
      {writing && <BotLine content={writing} unfinished t={t} />}
    </ol>
  );
}
