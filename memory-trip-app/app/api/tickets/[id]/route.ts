import { getCurrentUser } from "@/features/auth/dal";
import { handleTicketGet } from "@/features/bookings/http";
import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handleTicketGet(request, id, { getUser: getCurrentUser, db, storage: getStorage() });
}
