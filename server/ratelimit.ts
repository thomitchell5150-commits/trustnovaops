import { sql, lt } from "drizzle-orm";
import { db, t } from "../db/index.js";
import { HttpError } from "./http.js";

/** Fixed-window rate limiter persisted in Postgres so it holds across function instances. */
export async function rateLimit(key: string, limit: number, windowSec = 60) {
  const windowStart = Math.floor(Date.now() / 1000 / windowSec) * windowSec;
  const k = `${key}:${windowSec}:${windowStart}`;
  const [row] = await db
    .insert(t.rateLimits)
    .values({ key: k, windowStart: new Date(windowStart * 1000).toISOString(), count: 1 })
    .onConflictDoUpdate({ target: t.rateLimits.key, set: { count: sql`${t.rateLimits.count} + 1` } })
    .returning();
  if (Math.random() < 0.02) {
    await db.delete(t.rateLimits).where(lt(t.rateLimits.windowStart, new Date(Date.now() - 3600_000).toISOString()));
  }
  if (row && row.count > limit) throw new HttpError(429, "Rate limit exceeded. Please slow down.", { retryAfterSeconds: windowSec });
}
