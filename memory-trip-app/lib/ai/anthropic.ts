// The real AI. What people write leaves the app here and goes to the company behind the API, so this
// file is careful about two things: what is sent (prompts.ts) and that nothing of it reaches a log.
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { createT } from "@/lib/i18n";
import { languageOf } from "./language";
import { SYSTEM_PROMPT, toModelMessages } from "./prompts";
import { AiError, type ChatContext, type ChatProvider, type ChatTurn } from "./provider";

/** For the whole answer, retries included. LINE and people both stop waiting after about 30 seconds. */
const TIME_LIMIT_MS = 25_000;
/** Current models think before they write and that counts too, so this is far more than an answer
 *  needs. It caps what one answer can cost; the prompt keeps the answers short. */
const MAX_TOKENS = 4_000;

/** The part of the SDK used here, so that a test can pass a fake. */
export type AnthropicClient = { messages: Pick<Anthropic["messages"], "stream"> };

/** The kind of error only: an SDK error can quote the request in its message. */
const kindOf = (err: unknown): string =>
  err instanceof Anthropic.APIError && err.type ? err.type : err instanceof Error ? err.name : "unknown error";

export class AnthropicProvider implements ChatProvider {
  readonly external = true;

  constructor(
    private readonly client: AnthropicClient,
    private readonly model: string,
    private readonly timeLimitMs = TIME_LIMIT_MS,
  ) {}

  async reply(turns: readonly ChatTurn[], ctx: ChatContext): Promise<string> {
    const { content, stop_reason } = await this.ask(turns, ctx);
    if (stop_reason === "refusal") return createT(languageOf(turns[turns.length - 1].content, ctx.locale))("chat.refused");
    const text = content.map((block) => (block.type === "text" ? block.text : "")).join("");
    return text && stop_reason === "max_tokens" ? `${text}…` : text;
  }

  private async ask(turns: readonly ChatTurn[], ctx: ChatContext): Promise<Anthropic.Message> {
    const signal = AbortSignal.timeout(this.timeLimitMs);
    try {
      const stream = this.client.messages.stream(
        {
          model: this.model,
          max_tokens: MAX_TOKENS,
          output_config: { effort: "low" },
          system: SYSTEM_PROMPT,
          messages: toModelMessages(turns, ctx),
        },
        { signal },
      );
      stream.on("text", (piece) => ctx.onText?.(piece));
      return await stream.finalMessage();
    } catch (err) {
      throw new AiError(signal.aborted ? "timeout" : kindOf(err));
    }
  }
}

/** Reads AI_API_KEY and AI_MODEL. */
export function createAnthropicProvider(): AnthropicProvider {
  const { AI_API_KEY: apiKey, AI_MODEL: model } = process.env;
  if (!apiKey || !model) {
    throw new AiError('AI_PROVIDER="anthropic" needs AI_API_KEY and AI_MODEL (docs/CHATBOT.md)');
  }
  const client = new Anthropic({
    apiKey,
    maxRetries: 1,
    // Said here so that no variable (ANTHROPIC_LOG, ...) can make the SDK log or trace what people write.
    logLevel: "off",
    openTelemetry: false,
  });
  return new AnthropicProvider(client, model);
}
