export type LineLoginConfig = { channelId: string; liffId: string };

/** The LINE Login channel and its LIFF app, or null when signing in with LINE is not set up
 *  (docs/LINE-SETUP.md). Neither value is secret. */
export function lineLoginConfig(env: NodeJS.ProcessEnv = process.env): LineLoginConfig | null {
  const channelId = env.LINE_CHANNEL_ID?.trim();
  const liffId = env.LINE_LIFF_ID?.trim();
  if (!channelId || !liffId) return null;
  // A LIFF ID starts with the ID of its channel. Anything else is a mix-up of two channels: LINE would
  // refuse every token, so "not set up" is the honest answer.
  return liffId.startsWith(`${channelId}-`) ? { channelId, liffId } : null;
}
