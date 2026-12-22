import { ChatRoom } from "@/components/chat/chat-room";
import { clearChatAction } from "../actions";
import { chatStore } from "../chat-store";
import { useTitle, useView } from "../view";

export function ChatPage() {
  const { t } = useView();
  useTitle(t("nav.chat"));
  return <ChatRoom initial={chatStore.get()} clearAction={clearChatAction} />;
}
