// The pictures of tickets. Pure of Next.js, like features/media/http.ts.
import { receivePicture, servePicture, type MediaHttpDeps } from "@/features/media/http";
import { addTicketFor, readTicketFor } from "./core";
import { ticketFields } from "./schema";

export const handleTicketUpload = (request: Request, deps: MediaHttpDeps): Promise<Response> =>
  receivePicture(request, deps, ticketFields, async (actor, file, { bookingId }) => ({
    ticket: await addTicketFor(deps.db, deps.storage, actor, { bookingId, file }),
  }));

/** The browser keeps no copy of it: whoever has the phone next has to sign in to see a ticket. */
export function handleTicketGet(
  request: Request,
  id: string,
  { getUser, db, storage }: Pick<MediaHttpDeps, "getUser" | "db" | "storage">,
): Promise<Response> {
  const size = new URL(request.url).searchParams.get("size") === "thumb" ? "thumb" : "full";
  return servePicture(id, getUser, (coupleSpaceId) => readTicketFor(db, storage, coupleSpaceId, id, size));
}
