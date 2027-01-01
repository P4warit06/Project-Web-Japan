import type { ChatMessageDTO } from "@/features/chat/types";
import type { TFunction } from "@/lib/i18n";
import { SafetyCard } from "@/components/safety/safety-card";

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
        if (role === "system") {
          return (
            <li key={id}>
              <SafetyCard content={content} t={t} />
            </li>
          );
        }
        return role === "user" ? <MyLine key={id} content={content} t={t} /> : <BotLine key={id} content={content} t={t} />;
      })}
      {writing && <BotLine content={writing} unfinished t={t} />}
    </ol>
  );
}
