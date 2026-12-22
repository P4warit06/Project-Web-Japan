import "server-only";
import { MockProvider } from "./mock";
import type { ChatProvider } from "./provider";

/** Chosen by AI_PROVIDER. "mock" (the default) needs no key and sends nothing anywhere. */
export function getChatProvider(name = process.env.AI_PROVIDER || "mock"): ChatProvider {
  if (name === "mock") return new MockProvider();
  throw new Error(`AI_PROVIDER "${name}" is not supported yet (milestone M6). Use "mock".`);
}
