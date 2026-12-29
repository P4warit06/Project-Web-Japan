import type { Metadata } from "next";
import Link from "next/link";
import { idInAddress } from "@/features/common/form";
import { requireMember } from "@/features/auth/dal";
import { clearChatAction } from "@/features/chat/actions";
import { listChatMessages } from "@/features/chat/service";
import { usesRealAi } from "@/lib/ai/config";
import { getT } from "@/lib/i18n/server";
import { ChatMessages } from "@/components/chat/chat-messages";
import { ChatRoom } from "@/components/chat/chat-room";
import { buttonClass } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("nav.chat") };
}

export default async function ChatPage({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string | string[] }>;
}) {
  const { cursor: raw } = await searchParams;
  const cursor = idInAddress(raw);
  const [{ t }, page, user] = await Promise.all([getT(), listChatMessages({ cursor }), requireMember()]);
  const olderHref = page.nextCursor ? `/chat?cursor=${encodeURIComponent(page.nextCursor)}` : undefined;

  if (!cursor) {
    return (
      <ChatRoom
        initial={page.items}
        olderHref={olderHref}
        realAi={usesRealAi()}
        name={user.displayName}
        clearAction={clearChatAction}
      />
    );
  }

  // Older pages are for reading only; writing happens at the newest end.
  return (
    <>
      <PageHeader title={t("nav.chat")} />
      {olderHref && (
        <p className="mb-6">
          <Link href={olderHref} className={buttonClass("secondary")}>
            {t("chat.older")}
          </Link>
        </p>
      )}
      <ChatMessages messages={page.items} t={t} />
      <p className="mt-8">
        <Link href="/chat" className={buttonClass("secondary")}>
          {t("common.backToNewest")}
        </Link>
      </p>
    </>
  );
}
