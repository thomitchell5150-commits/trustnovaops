import { db, t } from "../db/index.js";
import type { Ctx } from "./auth.js";

export async function audit(ctx: Ctx, action: string, entityType?: string | null, entityId?: string | null, details: Record<string, unknown> = {}, outcome = "success") {
  try {
    await db.insert(t.auditLogs).values({
      tenantId: ctx.tenantId, actorId: ctx.user.id, actorRole: ctx.user.role, action,
      entityType: entityType ?? null, entityId: entityId ?? null, details, outcome, ip: ctx.ip,
    });
  } catch (e) {
    console.error("audit write failed", e);
  }
}
