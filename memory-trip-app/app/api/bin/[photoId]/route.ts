import { getCurrentUser } from "@/features/auth/dal";
import { handleBinThumbGet } from "@/features/bin/http";
import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";

export async function GET(_request: Request, ctx: { params: Promise<{ photoId: string }> }) {
  const { photoId } = await ctx.params;
  return handleBinThumbGet(photoId, { getUser: getCurrentUser, db, storage: getStorage() });
}
