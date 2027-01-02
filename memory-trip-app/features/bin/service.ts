import "server-only";
import { requireMember } from "@/features/auth/dal";
import type { Page } from "@/features/common/types";
import { db } from "@/lib/db";
import { getBinEntryFor, listBinFor } from "./core";
import type { BinEntryDTO } from "./types";

/** What was deleted last comes first. Scoped to the logged-in couple automatically. */
export async function listBin(cursor?: string): Promise<Page<BinEntryDTO>> {
  const { coupleSpaceId } = await requireMember();
  return listBinFor(db, coupleSpaceId, cursor);
}

/** What has just been deleted. Null if it is not in the bin (any more) OR belongs to another couple. */
export async function getBinEntry(id: string): Promise<BinEntryDTO | null> {
  const { coupleSpaceId } = await requireMember();
  return getBinEntryFor(db, coupleSpaceId, id);
}
