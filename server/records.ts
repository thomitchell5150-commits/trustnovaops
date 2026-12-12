import { db, t } from "../db/index.js";
import type { Ctx } from "./auth.js";
import { newId, nowIso, sha256 } from "./util.js";

export interface EventInput {
  sourceSystem: string; eventType: string; severity: string; description: string; correlationId: string;
  assetId?: string | null; agentId?: string | null; userId?: string | null; policyId?: string | null; policyVersion?: number | null;
  decision?: string | null; evidenceReference?: string | null; status?: string; simulated?: boolean; timestamp?: string;
}

export async function emitEvents(ctx: Ctx, inputs: EventInput[]) {
  if (!inputs.length) return [] as string[];
  const rows = inputs.map((e) => ({
    tenantId: ctx.tenantId, eventId: newId("EVT"), timestamp: e.timestamp || nowIso(), sourceSystem: e.sourceSystem,
    assetId: e.assetId ?? null, agentId: e.agentId ?? null, userId: e.userId ?? ctx.user.id, eventType: e.eventType,
    severity: e.severity, policyId: e.policyId ?? null, policyVersion: e.policyVersion ?? null, decision: e.decision ?? null,
    description: e.description, evidenceReference: e.evidenceReference ?? null, correlationId: e.correlationId,
    status: e.status || "new", simulated: e.simulated ?? true,
  }));
  await db.insert(t.events).values(rows);
  return rows.map((r) => r.eventId);
}

export async function addEvidence(ctx: Ctx, e: { title: string; type: string; sourceSystem: string; description?: string; content: Record<string, unknown>; correlationId?: string | null; simulated?: boolean; id?: string }, linksTo: { type: string; id: string }[] = []) {
  const id = e.id || newId("EVD");
  const content = { ...e.content, collectedAt: nowIso() };
  await db.insert(t.evidence).values({
    tenantId: ctx.tenantId, id, title: e.title, type: e.type, sourceSystem: e.sourceSystem, description: e.description || "",
    content, sha256: sha256(content), correlationId: e.correlationId ?? null, collectedBy: ctx.user.id, simulated: e.simulated ?? true,
  });
  if (linksTo.length) await addLinks(ctx, linksTo.map((l) => ({ fromType: "evidence", fromId: id, toType: l.type, toId: l.id })));
  return id;
}

export async function addLinks(ctx: Ctx, items: { fromType: string; fromId: string; toType: string; toId: string }[]) {
  if (!items.length) return;
  await db.insert(t.links).values(items.map((l) => ({ ...l, tenantId: ctx.tenantId, createdBy: ctx.user.id })));
}

export async function addActivity(ctx: Ctx, entityType: string, entityId: string, kind: string, body: string) {
  await db.insert(t.activities).values({ tenantId: ctx.tenantId, entityType, entityId, kind, body, actor: ctx.user.name });
}
