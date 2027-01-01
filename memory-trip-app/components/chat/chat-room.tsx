"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { readLines } from "@/features/chat/lines";
import { safetyReply } from "@/features/chat/respond";
import { MAX_MESSAGE_LENGTH, type ChatMessageDTO, type SendMessageResponse } from "@/features/chat/types";
import { tryTranslate } from "@/lib/i18n";
import { useLocale, useT } from "@/components/i18n/locale-provider";
import { ConfirmDelete } from "@/components/ui/confirm-delete";
import { buttonClass } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { ChatMessages } from "./chat-messages";

const SUGGESTIONS = ["chat.suggest.trip", "chat.suggest.tired", "chat.suggest.help"] as const;
/** The counter appears only when the limit is near. */
const COUNT_FROM = MAX_MESSAGE_LENGTH - 200;
/** This close to the end of the page (in px), someone is following the answer and not reading further up. */
const NEAR_END = 120;

/** `onText` gets the answer piece by piece while it is written. The result is what counts. */
async function post(message: { content: string; realAi: boolean }, onText: (piece: string) => void): Promise<SendMessageResponse> {
  let result: SendMessageResponse = { ok: false, error: "errors.chatFailed", status: 0 };
  try {
    const res = await fetch("/api/chat/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(message),
    });
    if (res.body) {
      await readLines(res.body, (line) => {
        if ("text" in line) onText(line.text);
        else result = line;
      });
    }
  } catch {
    // Offline, cut off in the middle, or not from this app: nothing arrived that counts.
  }
  return result;
}

/** A message that exists only on this screen (crypto.randomUUID is missing on plain http, so not used). */
const localMessage = (role: ChatMessageDTO["role"], content: string): ChatMessageDTO => {
  const now = new Date();
  return { id: `local-${role}-${now.getTime()}`, role, content, createdAt: now.toISOString() };
};

/** The whole chat page: title, conversation, and the box to write in. */
export function ChatRoom({
  initial,
  olderHref,
  realAi: pageSaysAi = false,
  name,
  clearAction,
}: {
  /** The newest messages, oldest first. */
  initial: ChatMessageDTO[];
  /** Link to the messages before `initial`, if there are any. */
  olderHref?: string;
  /** Messages go to an AI company. The page has to say so. */
  realAi?: boolean;
  /** Who is signed in. Shown, so that nobody writes into the wrong chat on a shared phone. */
  name?: string;
  clearAction: () => Promise<void>;
}) {
  const t = useT();
  const router = useRouter();
  const locale = useLocale();
  const [messages, setMessages] = useState(initial);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<{ content: string; answer: string } | null>(null);
  const [error, setError] = useState<string>();
  const [cleared, setCleared] = useState(false);
  const [aiSince, setAiSince] = useState(false); // the server has switched to a real AI since this page was opened
  const realAi = pageSaysAi || aiSince;
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const following = useRef(true);
  const clears = useRef(0); // an answer to something written before the last clearing is not shown any more

  // Someone who scrolls up while an answer is being written wants to read there: do not pull them back.
  useEffect(() => {
    const onScroll = () => {
      const { scrollHeight, clientHeight } = document.documentElement;
      following.current = scrollHeight - clientHeight - window.scrollY < NEAR_END;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Keep the newest words in view. A safety message is long, so that one is shown from its top.
  const last = messages.at(-1);
  useEffect(() => {
    if (!last && !pending) return;
    const frame = requestAnimationFrame(() => {
      if (last?.role === "system" && !pending) {
        log.current?.querySelector("ol > li:last-child")?.scrollIntoView({ block: "start" });
      } else if (following.current) {
        window.scrollTo({ top: document.documentElement.scrollHeight });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [last, pending]);

  // After clearing, the dialog closes and takes the focus with it: put it in the writing box.
  useEffect(() => {
    if (cleared) input.current?.focus();
  }, [cleared]);

  const send = async (text: string) => {
    const content = text.trim();
    if (!content || pending) {
      input.current?.focus();
      return;
    }
    setDraft("");
    setError(undefined);
    setCleared(false);
    setPending({ content, answer: "" });
    following.current = true;
    const before = clears.current;
    const result = await post({ content, realAi }, (piece) => {
      if (clears.current === before) setPending((p) => p && { ...p, answer: p.answer + piece });
    });
    if (clears.current !== before) return;
    setPending(null);
    if (result.ok) {
      setMessages((prev) => [...prev, ...result.messages]);
      router.refresh(); // or the Back button would later show this page without the new messages
      return;
    }
    // The server checks for a cry for help first. If it could not be reached, check here, so the
    // phone numbers show up even without a connection.
    const safety = safetyReply(content, locale);
    if (safety) {
      setMessages((prev) => [...prev, localMessage("user", content), localMessage(safety.role, safety.content)]);
      return;
    }
    setError(result.error);
    // From now on the page says who gets the messages. No router.refresh(): after a new deployment that
    // loads the page anew, and the text and this explanation would be gone.
    if (result.status === 409) setAiSince(true);
    setDraft((newer) => (newer ? `${content}\n${newer}` : content)); // give the text back
  };

  const clear = async () => {
    await clearAction();
    clears.current += 1;
    setPending(null);
    setMessages([]);
    setCleared(true);
  };

  const shown: ChatMessageDTO[] = pending
    ? [...messages, { id: "pending", role: "user", content: pending.content, createdAt: "" }]
    : messages;

  return (
    <>
      <PageHeader
        title={t("nav.chat")}
        actions={
          shown.length > 0 && (
            <ConfirmDelete
              action={clear}
              id="chat"
              triggerLabel={t("chat.clear")}
              title={t("chat.clear.title")}
              body={t(realAi ? "chat.ai.clear" : "chat.clear.body")}
              confirmLabel={t("chat.clear.confirm")}
              pendingLabel={t("common.deleting")}
              cancelLabel={t("common.cancel")}
            />
          )
        }
      />

      {/* Tall enough to push the writing box to the bottom of the screen in a short chat. */}
      <div className="min-h-[calc(100dvh-20.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] lg:min-h-[calc(100dvh-25.5rem)]">
        <p className="mb-6 max-w-[36rem] text-[0.9375rem] text-soft">
          {name && t("chat.writingAs", { name })} {t("chat.private")}
        </p>
        {olderHref && messages.length > 0 && (
          <p className="mb-6">
            <Link href={olderHref} className={buttonClass("secondary")}>
              {t("chat.older")}
            </Link>
          </p>
        )}
        <div ref={log} role="log" aria-label={t("chat.log")}>
          {shown.length > 0 ? (
            <ChatMessages messages={shown} writing={pending?.answer} t={t} />
          ) : (
            <section>
              <h2 className="voice text-xl font-semibold">{t("chat.empty.title")}</h2>
              <p className="mt-1 max-w-[32rem] text-soft">{t(realAi ? "chat.ai.empty" : "chat.empty.body")}</p>
              <ul className="mt-4 flex flex-wrap gap-2">
                {SUGGESTIONS.map((key) => (
                  <li key={key}>
                    <button type="button" className="chip text-left" onClick={() => void send(t(key))}>
                      {t(key)}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      <p role="status" className="mt-4 min-h-7 text-soft">
        {pending ? t("chat.typing") : cleared ? t("chat.cleared") : ""}
      </p>

      {/* Stays in reach while the page scrolls; on phones it sits on top of the tab bar. */}
      <div className="sticky bottom-[calc(var(--tab-h)+env(safe-area-inset-bottom))] z-10 -mx-4 -mb-11 border-t border-rule bg-paper px-4 py-3 md:mx-0 md:-mb-5 md:px-0 lg:bottom-0 lg:-mb-12">
        {error && (
          <p role="alert" className="mb-2 font-medium text-danger">
            {tryTranslate(t, error)}
          </p>
        )}
        {/* A function as `action` also covers a tap before the page has fully loaded: React keeps it
            and runs it later, so the message can never end up in the page address. */}
        <form action={(form) => void send(String(form.get("content") ?? ""))} className="flex flex-wrap items-end gap-3">
          <label htmlFor="chat-content" className="sr-only">
            {t("chat.input")}
          </label>
          <textarea
            ref={input}
            id="chat-content"
            name="content"
            rows={1}
            maxLength={MAX_MESSAGE_LENGTH}
            placeholder={t("chat.placeholder")}
            aria-describedby="chat-banner"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              // Enter sends with a real keyboard; on a phone it starts a new line, as in LINE.
              const plainEnter = e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing;
              if (!plainEnter || !window.matchMedia("(pointer: fine)").matches) return;
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }}
            className="control chat-input min-w-0 flex-[1_1_9rem]"
          />
          <button type="submit" className={buttonClass("primary", "ml-auto shrink-0")} aria-disabled={pending !== null}>
            {t("chat.send")}
          </button>
        </form>
        <div className="mt-2 flex items-center justify-between gap-3 text-sm">
          <p id="chat-banner" className="font-medium">
            {t(realAi ? "chat.ai.banner" : "chat.banner")}
          </p>
          {draft.length >= COUNT_FROM && (
            <p className="shrink-0 text-soft tabular-nums">
              {draft.length}/{MAX_MESSAGE_LENGTH}
            </p>
          )}
        </div>
      </div>
    </>
  );
}
