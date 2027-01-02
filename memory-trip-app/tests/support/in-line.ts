// Two people at the same moment, without depending on luck.
import { holdBook, PATIENT } from "@/lib/db-lock";
import type { Db } from "@/lib/db-client";

/** How many wait for what this transaction holds, or for somebody who waits for it. (Not from pg_stat_activity: within
 *  a transaction that stays as it was at the first look.) */
async function countWaiting(tx: Pick<Db, "$queryRaw">): Promise<number> {
  const [{ count }] = await tx.$queryRaw<{ count: number }[]>`
    WITH RECURSIVE line AS (
      SELECT pg_backend_pid() AS pid
      UNION SELECT waiting.pid FROM pg_locks waiting JOIN line ON NOT waiting.granted AND line.pid = ANY(pg_blocking_pids(waiting.pid))
    ) SELECT count(*)::int - 1 AS "count" FROM line`;
  return count;
}

/** Somebody has the book. Meanwhile these start one after the other and have to wait, and then they get it in this order.
 *  So whoever looks something up too early has seen the book as it was before the one in front has changed it.
 *  `results`: what each of them returned, or its error. `waiting`: how many really had to wait. */
export async function inLine(db: Db, coupleSpaceId: string, ...starts: (() => Promise<unknown>)[]) {
  const running: Promise<unknown>[] = [];
  let waiting = 0;
  await db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    for (const start of starts) {
      let hasEnded = false;
      running.push(start().catch((err: unknown) => err).finally(() => (hasEnded = true)));
      const giveUpAt = Date.now() + 3000;
      while (!hasEnded && (await countWaiting(tx)) <= waiting) {
        if (Date.now() > giveUpAt) throw new Error("It neither ends nor waits for the book");
        await new Promise((later) => setTimeout(later, 1));
      }
      if (!hasEnded) waiting++;
    }
  }, PATIENT);
  return { waiting, results: await Promise.all(running) };
}
