// GitHub Pages has no server, so the demo answers the app's two API requests itself:
//  - POST /api/media (photo uploader): shrinks the photo again (small enough for the
//    browser's ~5 MB of storage) and keeps it in the demo store;
//  - POST /api/chat/messages (chat): the same safety rule and rule-based bot as the server.
// Every other request goes to the real network function untouched.
import { botReply, safetyReply } from "@/features/chat/respond";
import { sendMessageSchema } from "@/features/chat/schema";
import type { ChatMessageDTO } from "@/features/chat/types";
import { readTakenAt } from "@/features/media/taken-at";
import { MockProvider } from "@/lib/ai/mock";
import { addMedia, type MediaRec } from "./data";
import { newId, storageFull } from "./actions";
import { chatStore } from "./chat-store";
import { demoStore, localeStore } from "./store";
import { DEMO_USER_NAME } from "./view";

const FULL_SIDE = 1280;
const THUMB_SIDE = 360;

type Fail = { ok: false; error: string; status: number };
const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const fail = (error: string, status: number): Response => json({ ok: false, error, status } satisfies Fail, status);

async function toJpegDataUrl(bitmap: ImageBitmap, maxSide: number, quality: number) {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.drawImage(bitmap, 0, 0, width, height);
  return { url: canvas.toDataURL("image/jpeg", quality), width, height };
}

async function handleUpload(body: BodyInit | null | undefined): Promise<Response> {
  if (!(body instanceof FormData)) return fail("errors.uploadFailed", 400);
  const file = body.get("file");
  const tripId = body.get("tripId");
  const memoryId = body.get("memoryId");
  if (!(file instanceof Blob) || typeof tripId !== "string") return fail("errors.uploadFailed", 400);
  if (!file.type.startsWith("image/")) return fail("errors.unsupportedImage", 415);

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return fail("errors.unsupportedImage", 415);
  }
  try {
    const full = await toJpegDataUrl(bitmap, FULL_SIDE, 0.72);
    const thumb = await toJpegDataUrl(bitmap, THUMB_SIDE, 0.7);
    const media: MediaRec = {
      id: newId(),
      tripId,
      memoryId: typeof memoryId === "string" && memoryId ? memoryId : null,
      width: full.width,
      height: full.height,
      takenAt: readTakenAt(String(body.get("takenAt") ?? ""))?.toISOString() ?? null,
      createdAt: new Date().toISOString(),
      thumbUrl: thumb.url,
      fullUrl: full.url,
      lovedBy: [],
    };
    const next = addMedia(demoStore.get(), media);
    if (!next) return fail("errors.notFound", 404);
    if (!demoStore.commit(next)) return fail(storageFull(), 507);
    return json({ ok: true, media }, 201);
  } catch {
    return fail("errors.uploadFailed", 500);
  } finally {
    bitmap.close();
  }
}

const bot = new MockProvider();

async function handleChat(body: BodyInit | null | undefined): Promise<Response> {
  const parsed = sendMessageSchema.safeParse(typeof body === "string" ? JSON.parse(body) : null);
  if (!parsed.success) return fail("errors.invalid", 400);
  const { content } = parsed.data;
  const locale = localeStore.get();
  const history = chatStore.get();
  const reply =
    safetyReply(content, locale) ?? (await botReply(bot, history, content, { locale, displayName: DEMO_USER_NAME }));
  const createdAt = new Date().toISOString();
  const messages: ChatMessageDTO[] = [
    { id: newId(), role: "user", content, createdAt },
    { id: newId(), ...reply, createdAt },
  ];
  chatStore.set([...history, ...messages]);
  return json({ ok: true, messages }, 201);
}

export function installFakeApi() {
  const realFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const method = (init?.method ?? "GET").toUpperCase();
    if (method === "POST") {
      const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const { pathname } = new URL(raw, window.location.href);
      if (pathname.endsWith("/api/media")) return handleUpload(init?.body);
      if (pathname.endsWith("/api/chat/messages")) return handleChat(init?.body);
    }
    return realFetch(input, init);
  };
}
