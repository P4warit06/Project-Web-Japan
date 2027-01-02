// The small pictures of the bin. Pure of Next.js, like features/media/http.ts.
import { servePicture, type MediaHttpDeps } from "@/features/media/http";
import { readBinThumbFor } from "./core";

/** The browser keeps no copy of it: what somebody deletes for good is gone here too. */
export const handleBinThumbGet = (
  photoId: string,
  { getUser, db, storage }: Pick<MediaHttpDeps, "getUser" | "db" | "storage">,
): Promise<Response> => servePicture(photoId, getUser, (coupleSpaceId) => readBinThumbFor(db, storage, coupleSpaceId, photoId));
