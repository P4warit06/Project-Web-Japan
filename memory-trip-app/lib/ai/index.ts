import "server-only";
import { createAnthropicProvider } from "./anthropic";
import { aiProviderName } from "./config";
import { MockProvider } from "./mock";
import { AiError, type ChatProvider } from "./provider";

/** The provider named by AI_PROVIDER. A wrong name or a missing setting is an error, never a silent
 *  change to another provider. */
export function getChatProvider(name = aiProviderName()): ChatProvider {
  if (name === "mock") return new MockProvider();
  if (name === "anthropic") return createAnthropicProvider();
  throw new AiError('AI_PROVIDER must be "mock" or "anthropic"');
}
