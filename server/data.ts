import { and, eq, gte, desc } from "drizzle-orm";
import { db, t } from "../db/index.js";
import { computeTrust, DEFAULT_TRUST_WEIGHTS, type TrustWeights } from "../shared/rbac.js";

export const byTenant = <T extends { tenantId: any }>(table: T, tenantId: string) => eq((table as any).tenantId, tenantId);

export async function getSettings(tenantId: string) {
  const [s] = await db.select().from(t.tenantSettings).where(eq(t.tenantSettings.tenantId, tenantId));
  return s || { tenantId, trustWeights: DEFAULT_TRUST_WEIGHTS, frameworkScope: {}, realTargetTestingEnabled: false, demoMode: true, updatedAt: null, updatedBy: null };
}

export async function agentTrust(tenantId: string) {
  const [reviews, settings] = await Promise.all([
    db.select().from(t.agentReviews).where(eq(t.agentReviews.tenantId, tenantId)).orderBy(desc(t.agentReviews.createdAt)),
    getSettings(tenantId),
  ]);
  const weights = settings.trustWeights as TrustWeights;
  const latest = new Map<string, (typeof reviews)[number]>();
  for (const r of reviews) if (!latest.has(r.agentId)) latest.set(r.agentId, r);
  const trustOf = (agentId: string) => {
    const r = latest.get(agentId);
    return { ...computeTrust(r?.scores as any, weights, (r?.mandatoryFailures as string[]) || []), review: r || null };
  };
  return { trustOf, weights, reviews };
}

export async function loadCore(tenantId: string, sinceDays = 90) {
  const since = new Date(Date.now() - sinceDays * 86400_000).toISOString();
  const [assets, agents, findings, events, investigations, controls, evidenceLinks, relationships] = await Promise.all([
    db.select().from(t.assets).where(eq(t.assets.tenantId, tenantId)),
    db.select().from(t.agents).where(eq(t.agents.tenantId, tenantId)),
    db.select().from(t.findings).where(eq(t.findings.tenantId, tenantId)),
    db.select().from(t.events).where(and(eq(t.events.tenantId, tenantId), gte(t.events.timestamp, since))).orderBy(desc(t.events.timestamp)),
    db.select().from(t.investigations).where(eq(t.investigations.tenantId, tenantId)),
    db.select().from(t.controls).where(eq(t.controls.tenantId, tenantId)),
    db.select().from(t.links).where(and(eq(t.links.tenantId, tenantId), eq(t.links.fromType, "evidence"))),
    db.select().from(t.relationships).where(eq(t.relationships.tenantId, tenantId)),
  ]);
  return { assets, agents, findings, events, investigations, controls, evidenceLinks, relationships };
}

/** Resolves {type,id} references to display labels for drawers and timelines. */
export async function resolveRefs(tenantId: string, refs: { type: string; id: string }[]) {
  const ids = (type: string) => [...new Set(refs.filter((r) => r.type === type).map((r) => r.id))];
  const out: Record<string, any> = {};
  const load = async (type: string, table: any, key: string) => {
    const want = ids(type);
    if (!want.length) return;
    const rows = await db.select().from(table).where(eq(table.tenantId, tenantId));
    for (const r of rows as any[]) if (want.includes(r[key])) out[`${type}:${r[key]}`] = r;
  };
  await Promise.all([
    load("asset", t.assets, "id"), load("event", t.events, "eventId"), load("evidence", t.evidence, "id"), load("finding", t.findings, "id"),
    load("control", t.controls, "id"), load("decision", t.decisions, "id"), load("investigation", t.investigations, "id"),
  ]);
  return out;
}
