import Link from "next/link";
import { removeMemoryPermissionAction, setMemoryUseAction } from "@/features/ai-memory/actions";
import { MAX_ALLOWED } from "@/features/ai-memory/core";
import { getChatbotMemories } from "@/features/ai-memory/service";
import type { ChatbotMemories } from "@/features/ai-memory/types";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { getT } from "@/lib/i18n/server";
import { SaveSwitch } from "@/components/ai-memory/save-switch";
import { formatDate } from "@/components/format";
import { SettingsSection } from "@/components/settings/settings-section";
import { buttonClass } from "@/components/ui/button";
import { KeepFocus } from "@/components/ui/keep-focus";

/** What the chatbot may know about you: the main switch, and the memories it may use. */
export async function ChatbotSection() {
  const [{ t, locale }, memories] = await Promise.all([getT(), getChatbotMemories()]);
  if (!memories) return <SettingsSection id="set-ai" title={t("ai.title")} hint={t("ai.simple")} />;
  return (
    <SettingsSection id="set-ai" title={t("ai.title")} hint={t("ai.hint")}>
      <SaveSwitch action={setMemoryUseAction} on={memories.on} label={t("ai.use")} hint={t("ai.useOff")} />
      <AllowedMemories items={memories.allowed} on={memories.on} t={t} locale={locale} />
    </SettingsSection>
  );
}

function AllowedMemories({ items, on, t, locale }: {
  items: ChatbotMemories["allowed"];
  /** The main switch. Off: a memory has no switch of its own, so there is nothing to choose. */
  on: boolean;
  t: TFunction;
  locale: Locale;
}) {
  return (
    <KeepFocus className="mt-6 max-w-[36rem]" heading={t("ai.allowed", { count: items.length, max: MAX_ALLOWED })}>
      {items.length === 0 && !on && <p className="mt-1 text-soft">{t("ai.noneOff")}</p>}
      {items.length === 0 && on && (
        <>
          <p className="mt-1 mb-3 text-soft">{t("ai.none")}</p>
          <Link href="/memories" className={buttonClass("secondary")}>
            {t("ai.toMemories")}
          </Link>
        </>
      )}
      <ul className="divide-y divide-rule">
        {items.map(({ id, title, tripTitle, happenedAt }) => (
          <li key={id} className="flex items-center justify-between gap-4 py-3">
            <Link href={`/memories/${id}`} className="min-w-0 [overflow-wrap:anywhere] hover:underline">
              <span className="voice block font-semibold">{title}</span>
              <span className="block text-[0.9375rem] text-soft">
                {tripTitle}, {formatDate(happenedAt, locale)}
              </span>
            </Link>
            <form action={removeMemoryPermissionAction} className="shrink-0">
              <input type="hidden" name="id" value={id} />
              <button type="submit" className={buttonClass("secondary")} aria-label={t("ai.removeOne", { title })}>
                {t("ai.remove")}
              </button>
            </form>
          </li>
        ))}
      </ul>
    </KeepFocus>
  );
}
