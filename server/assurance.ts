import { and, eq } from "drizzle-orm";
import { db, t } from "../db/index.js";
import { HttpError } from "./http.js";
import { arr } from "./util.js";

export const ASSURANCE_DIMENSIONS = ["identity", "authorization", "data_protection", "model_security", "runtime_controls", "monitoring", "governance", "evidence"] as const;

/** Computes Mission Assurance readiness for an application or agent from stored records. */
export async function computeAssessment(tenantId: string, assetId: string) {
  const T = tenantId;
  const [assets, agents, findings, rels, policies, testRuns, controls, links, events] = await Promise.all([
    db.select().from(t.assets).where(eq(t.assets.tenantId, T)),
    db.select().from(t.agents).where(eq(t.agents.tenantId, T)),
    db.select().from(t.findings).where(eq(t.findings.tenantId, T)),
    db.select().from(t.relationships).where(eq(t.relationships.tenantId, T)),
    db.select().from(t.policies).where(eq(t.policies.tenantId, T)),
    db.select().from(t.testRuns).where(eq(t.testRuns.tenantId, T)),
    db.select().from(t.controls).where(eq(t.controls.tenantId, T)),
    db.select().from(t.links).where(and(eq(t.links.tenantId, T), eq(t.links.fromType, "evidence"))),
    db.select({ assetId: t.events.assetId, agentId: t.events.agentId, ts: t.events.timestamp }).from(t.events).where(eq(t.events.tenantId, T)),
  ]);
  const target = assets.find((a) => a.id === assetId);
  if (!target) throw new HttpError(404, "Asset not found");
  const scopeIds = new Set([assetId, ...rels.filter((r) => r.sourceId === assetId).map((r) => r.targetId)]);
  const scopeAgents = agents.filter((g) => scopeIds.has(g.id) || g.applicationId === assetId || g.id === assetId);
  scopeAgents.forEach((g) => { scopeIds.add(g.id); if (g.modelId) scopeIds.add(g.modelId); arr(g.authorizedData).forEach((d) => scopeIds.add(d)); arr(g.approvedTools).forEach((x) => scopeIds.add(x)); });
  const scopeAssets = assets.filter((a) => scopeIds.has(a.id));
  const open = findings.filter((f) => f.status !== "closed" && f.assetId && scopeIds.has(f.assetId));
  const pen = (cats: string[]) => open.filter((f) => cats.includes(f.category)).reduce((s, f) => s + ({ CRITICAL: 40, HIGH: 25, MEDIUM: 10, LOW: 5 } as any)[f.severity] || 0, 0);
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
  const ratio = (a: number, b: number) => (b ? a / b : 1);
  const activePol = new Set(policies.filter((p) => p.status === "active").map((p) => p.id));
  const models = scopeAssets.filter((a) => a.type === "model");
  const recent = Date.now() - 30 * 86400_000;
  const agentRuns = testRuns.filter((r) => scopeIds.has(r.targetId));
  const scopeControls = controls.filter((c) => c.applicable && arr(c.assetIds).some((x) => scopeIds.has(x)));
  const evidenceForScope = new Set(links.filter((l) => l.toType === "asset" && scopeIds.has(l.toId)).map((l) => l.fromId));
  const recentEvents = events.filter((e) => (scopeIds.has(e.assetId || "") || scopeIds.has(e.agentId || "")) && new Date(e.ts).getTime() > recent).length;

  const dims: Record<string, { score: number; detail: string }> = {
    identity: { score: clamp(ratio(scopeAgents.filter((g) => g.identityVerified).length, scopeAgents.length) * 100 - pen(["authentication"])), detail: `${scopeAgents.filter((g) => g.identityVerified).length}/${scopeAgents.length} agent identities verified` },
    authorization: { score: clamp(100 - pen(["agent_privileges", "tool_authorization", "endpoint_exposure"])), detail: `${open.filter((f) => ["agent_privileges", "tool_authorization", "endpoint_exposure"].includes(f.category)).length} open authorization findings` },
    data_protection: { score: clamp(100 - pen(["data_restrictions"]) - scopeAssets.filter((a) => a.classification === "RESTRICTED").length * 3), detail: `${scopeAssets.filter((a) => a.classification === "RESTRICTED").length} RESTRICTED data assets in scope` },
    model_security: { score: clamp(ratio(models.filter((m) => m.approved).length, models.length) * 100 - pen(["model_approval"]) * 0.5 - agentRuns.filter((r) => !r.passed && r.testId === "T-PI-01").length * 15), detail: `${models.filter((m) => m.approved).length}/${models.length} models approved` },
    runtime_controls: { score: clamp(ratio(scopeAgents.filter((g) => g.policyId && activePol.has(g.policyId)).length, scopeAgents.length) * 100 - pen(["policy_coverage"]) * 0.5), detail: `${scopeAgents.filter((g) => g.policyId && activePol.has(g.policyId)).length}/${scopeAgents.length} agents under active SENTINEL policy` },
    monitoring: { score: clamp((recentEvents > 0 ? 80 : 40) + Math.min(20, recentEvents) - pen(["logging"])), detail: `${recentEvents} NOVA events in last 30 days` },
    governance: { score: clamp(scopeControls.length ? ratio(scopeControls.filter((c) => c.status === "implemented").length, scopeControls.length) * 100 : 40), detail: `${scopeControls.filter((c) => c.status === "implemented").length}/${scopeControls.length} mapped controls implemented` },
    evidence: { score: clamp(Math.min(100, evidenceForScope.size * 12) - (agentRuns.some((r) => new Date(r.runAt).getTime() > recent) ? 0 : 20)), detail: `${evidenceForScope.size} evidence records linked` },
  };
  const readiness = Math.round(Object.values(dims).reduce((s, d) => s + d.score, 0) / ASSURANCE_DIMENSIONS.length);
  const gaps = Object.entries(dims).filter(([, d]) => d.score < 70).map(([k, d]) => ({ dimension: k, score: d.score, detail: d.detail }));
  const conditions = Object.entries(dims).filter(([, d]) => d.score >= 50 && d.score < 80).map(([k]) => `Raise ${k.replace(/_/g, " ")} to ≥80 within 30 days`);
  const hasCritical = open.some((f) => f.severity === "CRITICAL");
  const residualRisk = hasCritical || readiness < 50 ? "CRITICAL" : readiness < 70 ? "HIGH" : readiness < 85 ? "MODERATE" : "LOW";
  const requiredApprovals = ["Security Administrator", "Compliance Officer", ...(scopeAssets.some((a) => a.classification === "RESTRICTED") ? ["Data Owner"] : [])];
  return { dimensions: dims, readiness, gaps, conditions, residualRisk, requiredApprovals, openFindings: open.map((f) => ({ id: f.id, severity: f.severity, title: f.title })), scope: scopeAssets.map((a) => ({ id: a.id, name: a.name, type: a.type })) };
}
