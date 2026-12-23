import "server-only";

/** Chosen by AI_PROVIDER. "mock" (the default) needs no key and sends nothing anywhere. */
export const aiProviderName = (): string => process.env.AI_PROVIDER || "mock";

/** With a real AI, messages leave the app, every answer costs money, and the memories a person allowed
 *  are used. Pages ask here what to tell people and which switches to show, without loading an SDK. */
export const usesRealAi = (): boolean => aiProviderName() !== "mock";
