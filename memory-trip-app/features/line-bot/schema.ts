// The events the bot understands, in LINE's own shape:
// https://developers.line.biz/en/reference/messaging-api/#webhook-event-objects
// LINE adds events and fields at any time without telling. So a field we do not know is ignored and an
// event we do not know is skipped; neither is an error.
import { z } from "zod";

const id = z.string().min(1);

// Only one-to-one chats: whatever comes from a group or a room has another `source` and is skipped.
const event = z.object({
  webhookEventId: id,
  source: z.object({ type: z.literal("user"), userId: id }),
});
// Without a reply token LINE does not want an answer from us (`mode` is "standby" then).
const answerable = event.extend({ replyToken: id });

const eventSchema = z.discriminatedUnion("type", [
  answerable.extend({
    type: z.literal("message"),
    // When it was written, in milliseconds. 0 = long ago: a message without it must not be skipped.
    timestamp: z.number().catch(0),
    // Pictures, sounds and most stickers have no `text`. A sticker with words typed on it has.
    message: z.object({ id, text: z.string().optional() }),
  }),
  answerable.extend({ type: z.literal("follow") }),
  event.extend({ type: z.literal("unsend"), unsend: z.object({ messageId: id }) }),
]);

export type LineEvent = z.infer<typeof eventSchema>;
export type UnsendEvent = Extract<LineEvent, { type: "unsend" }>;
export type MessageEvent = Extract<LineEvent, { type: "message" }>;
export type AnswerableEvent = Exclude<LineEvent, UnsendEvent>;

const webhookSchema = z.object({ events: z.array(z.unknown()) });

/** The events we understand, or null when this is not a webhook body at all. */
export function parseWebhook(body: string): LineEvent[] | null {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return null;
  }
  const webhook = webhookSchema.safeParse(json);
  return webhook.success ? webhook.data.events.flatMap((e) => eventSchema.safeParse(e).data ?? []) : null;
}
