import { z } from "zod";
import { and, eq, desc } from "drizzle-orm";
import { db, t } from "../../db/index.js";
import { route } from "../router.js";
import { readJson, HttpError } from "../http.js";
import { requirePerm } from "../auth.js";
import { audit } from "../audit.js";
import { emitEvents, addEvidence, addLinks } from "../records.js";
import { agentTrust, loadCore } from "../data.js";
import { postureScores } from "../posture.js";
import { newId, nowIso, arr, CLASSIFICATIONS } from "../util.js";
import { TRUST_DIMENSIONS } from "../../shared/rbac.js";

const ASSET_TYPES = ["model", "application", "agent", "rag_pipeline", "endpoint", "tool", "data_source", "service_account"] as const;
const PREFIX: Record<string, string> = { model: "MDL", application: "APP", agent: "AGT", rag_pipeline: "RAG", endpoint: "EPT", tool: "TL", data_source: "DS", service_account: "SVC" };
const RISK = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;
const str = (max = 200) => z.string().trim().min(1).max(max);
const AssetBody = z.object({
  name: str(), type: z.enum(ASSET_TYPES), provider: str(100), platform: str(100), version: z.string().max(50).default("1.0"),
  environment: z.enum(["production", "staging", "development"]), owner: str(100), businessUnit: str(100),
  classification: z.enum(CLASSIFICATIONS), risk: z.enum(RISK), approved: z.boolean().default(true),
  policyIds: z.array(z.string().max(64)).max(20).default([]), attributes: z.record(z.string(), z.any()).default({}),
});
const getAsset = async (T: string, id: string) => {
  const [a] = await db.select().from(t.assets).where(and(eq(t.assets.tenantId, T), eq(t.assets.id, id)));
  if (!a) throw new HttpError(404, "Asset not found");
  return a;
};

route("GET", "/assets", async ({ ctx, url }) => {
  const q = Object.fromEntries(url.searchParams.entries());
  const core = await loadCore(ctx.tenantId, 30);
  const scores = postureScores(core.assets, core.findings, core.relationships).byAsset;
  let rows = core.assets.map((a) => ({ ...a, postureScore: scores[a.id] ?? null, openFindings: core.findings.filter((f) => f.assetId === a.id && f.status !== "closed").length }));
  if (q.type) rows = rows.filter((a) => a.type === q.type);
  if (q.environment) rows = rows.filter((a) => a.environment === q.environment);
  if (q.status) rows = rows.filter((a) => a.status === q.status);
  if (q.risk) rows = rows.filter((a) => a.risk === q.risk);
  if (q.platform) rows = rows.filter((a) => a.platform === q.platform);
  if (q.classification) rows = rows.filter((a) => a.classification === q.classification);
  if (q.q) { const s = q.q.toLowerCase(); rows = rows.filter((a) => [a.id, a.name, a.provider, a.owner, a.platform].some((v) => v.toLowerCase().includes(s))); }
  return { items: rows, total: rows.length };
});

route("GET", "/assets/:id", async ({ ctx, params }) => {
  const T = ctx.tenantId;
  const a = await getAsset(T, params.id);
  const [rels, assets, findings, events, evLinks, agent] = await Promise.all([
    db.select().from(t.relationships).where(eq(t.relationships.tenantId, T)),
    db.select({ id: t.assets.id, name: t.assets.name, type: t.assets.type }).from(t.assets).where(eq(t.assets.tenantId, T)),
    db.select().from(t.findings).where(and(eq(t.findings.tenantId, T), eq(t.findings.assetId, a.id))),
    db.select().from(t.events).where(and(eq(t.events.tenantId, T), eq(t.events.assetId, a.id))).orderBy(desc(t.events.timestamp)).limit(25),
    db.select().from(t.links).where(and(eq(t.links.tenantId, T), eq(t.links.toType, "asset"), eq(t.links.toId, a.id))),
    db.select().from(t.agents).where(and(eq(t.agents.tenantId, T), eq(t.agents.id, a.id))),
  ]);
  const names = new Map(assets.map((x) => [x.id, x]));
  const evidenceIds = evLinks.filter((l) => l.fromType === "evidence").map((l) => l.fromId);
  const evidence = evidenceIds.length ? (await db.select().from(t.evidence).where(eq(t.evidence.tenantId, T))).filter((e) => evidenceIds.includes(e.id)) : [];
  return {
    asset: a, agent: agent[0] || null, findings, events, evidence: evidence.slice(0, 25),
    relationships: rels.filter((r) => r.sourceId === a.id || r.targetId === a.id).map((r) => ({ ...r, direction: r.sourceId === a.id ? "out" : "in", other: names.get(r.sourceId === a.id ? r.targetId : r.sourceId) || null })),
  };
});

route("POST", "/assets", async ({ ctx, req }) => {
  await requirePerm(ctx, "assets:write");
  const b = AssetBody.parse(await readJson(req));
  const id = newId(PREFIX[b.type]);
  await db.insert(t.assets).values({ tenantId: ctx.tenantId, id, ...b, source: "manual", demo: false });
  await emitEvents(ctx, [{ sourceSystem: "ASSET_REGISTRY", eventType: "asset.registered", severity: "INFORMATIONAL", assetId: id, description: `Asset registered: ${b.name} (${b.type})`, correlationId: newId("COR"), simulated: false }]);
  await audit(ctx, "asset.create", "asset", id, { name: b.name, type: b.type });
  return getAsset(ctx.tenantId, id);
});

route("PATCH", "/assets/:id", async ({ ctx, req, params }) => {
  await requirePerm(ctx, "assets:write", { type: "asset", id: params.id });
  const prev = await getAsset(ctx.tenantId, params.id);
  const b = AssetBody.partial().omit({ type: true }).parse(await readJson(req));
  await db.update(t.assets).set({ ...b, updatedAt: nowIso() }).where(and(eq(t.assets.tenantId, ctx.tenantId), eq(t.assets.id, params.id)));
  const changed = Object.keys(b).filter((k) => JSON.stringify((prev as any)[k]) !== JSON.stringify((b as any)[k]));
  await emitEvents(ctx, [{ sourceSystem: "ASSET_REGISTRY", eventType: "asset.updated", severity: "INFORMATIONAL", assetId: params.id, description: `Asset updated: ${prev.name} (${changed.join(", ") || "no changes"})`, correlationId: newId("COR"), simulated: false }]);
  await audit(ctx, "asset.update", "asset", params.id, { changed });
  return getAsset(ctx.tenantId, params.id);
});

for (const [action, status] of [["deactivate", "inactive"], ["activate", "active"]] as const) {
  route("POST", `/assets/:id/${action}`, async ({ ctx, params }) => {
    await requirePerm(ctx, "assets:write", { type: "asset", id: params.id });
    const a = await getAsset(ctx.tenantId, params.id);
    await db.update(t.assets).set({ status, updatedAt: nowIso() }).where(and(eq(t.assets.tenantId, ctx.tenantId), eq(t.assets.id, a.id)));
    if (a.type === "agent") await db.update(t.agents).set({ status, updatedAt: nowIso() }).where(and(eq(t.agents.tenantId, ctx.tenantId), eq(t.agents.id, a.id)));
    await emitEvents(ctx, [{ sourceSystem: "ASSET_REGISTRY", eventType: `asset.${action}d`, severity: action === "deactivate" ? "LOW" : "INFORMATIONAL", assetId: a.id, description: `Asset ${action}d: ${a.name}`, correlationId: newId("COR"), simulated: false }]);
    await audit(ctx, `asset.${action}`, "asset", a.id);
    return getAsset(ctx.tenantId, a.id);
  });
}

const DISCOVERABLE = [
  { name: "Shadow AI: browser extension calling public chatbot", type: "application", provider: "Unknown SaaS", platform: "OpenAI", environment: "production", classification: "INTERNAL", risk: "HIGH", approved: false },
  { name: "Bedrock Knowledge Base kb-legal-contracts", type: "rag_pipeline", provider: "AWS", platform: "AWS Bedrock", environment: "staging", classification: "CONFIDENTIAL", risk: "MEDIUM", approved: true },
  { name: "Vertex AI endpoint ep-demand-forecast", type: "endpoint", provider: "Google", platform: "Google Vertex AI", environment: "production", classification: "INTERNAL", risk: "MEDIUM", approved: true, attributes: { public: true, auth: "oidc", logging: true } },
  { name: "Azure AI Foundry agent hr-onboarding", type: "agent", provider: "Microsoft", platform: "Azure AI", environment: "development", classification: "CONFIDENTIAL", risk: "MEDIUM", approved: true },
  { name: "Foundry AIP Logic function contract-summarizer", type: "tool", provider: "Palantir", platform: "Palantir Foundry/AIP", environment: "production", classification: "CONFIDENTIAL", risk: "MEDIUM", approved: true },
];
route("POST", "/assets/discover", async ({ ctx }) => {
  await requirePerm(ctx, "assets:write");
  const existing = await db.select({ name: t.assets.name }).from(t.assets).where(eq(t.assets.tenantId, ctx.tenantId));
  const names = new Set(existing.map((e) => e.name));
  const found = DISCOVERABLE.filter((d) => !names.has(d.name)).slice(0, 2);
  const cor = newId("COR");
  for (const d of found) {
    const id = newId(PREFIX[d.type]);
    await db.insert(t.assets).values({ tenantId: ctx.tenantId, id, version: "unknown", owner: "Unassigned", businessUnit: "Unassigned", source: "demo-discovery", demo: true, attributes: {}, ...d });
    await emitEvents(ctx, [{ sourceSystem: "ASSET_REGISTRY", eventType: "asset.discovered", severity: d.approved ? "LOW" : "MEDIUM", assetId: id, description: `DEMO discovery found ${d.name}`, correlationId: cor }]);
  }
  await audit(ctx, "asset.discover", null, null, { found: found.length, demo: true });
  return { demo: true, discovered: found.length, message: found.length ? `DEMO discovery added ${found.length} synthetic asset(s).` : "DEMO discovery found no new synthetic assets." };
});

route("GET", "/graph", async ({ ctx }) => {
  const [assets, rels] = await Promise.all([
    db.select({ id: t.assets.id, name: t.assets.name, type: t.assets.type, risk: t.assets.risk, status: t.assets.status, classification: t.assets.classification }).from(t.assets).where(eq(t.assets.tenantId, ctx.tenantId)),
    db.select().from(t.relationships).where(eq(t.relationships.tenantId, ctx.tenantId)),
  ]);
  return { nodes: assets, edges: rels };
});
const RelBody = z.object({ sourceId: str(64), targetId: str(64), kind: z.enum(["uses_agent", "invokes_model", "calls_tool", "reads", "retrieves", "indexes", "authenticates_as", "exposes"]) });
route("POST", "/relationships", async ({ ctx, req }) => {
  await requirePerm(ctx, "assets:write");
  const b = RelBody.parse(await readJson(req));
  await getAsset(ctx.tenantId, b.sourceId); await getAsset(ctx.tenantId, b.targetId);
  const [r] = await db.insert(t.relationships).values({ tenantId: ctx.tenantId, ...b }).returning();
  await audit(ctx, "relationship.create", "asset", b.sourceId, b);
  return r;
});
route("DELETE", "/relationships/:id", async ({ ctx, params }) => {
  await requirePerm(ctx, "assets:write");
  await db.delete(t.relationships).where(and(eq(t.relationships.tenantId, ctx.tenantId), eq(t.relationships.id, Number(params.id))));
  await audit(ctx, "relationship.delete", "relationship", params.id);
  return { ok: true };
});

// ---------------- Agents ----------------
const getAgent = async (T: string, id: string) => {
  const [g] = await db.select().from(t.agents).where(and(eq(t.agents.tenantId, T), eq(t.agents.id, id)));
  if (!g) throw new HttpError(404, "Agent not found");
  return g;
};
route("GET", "/agents", async ({ ctx }) => {
  const T = ctx.tenantId;
  const [agents, assets, decisions] = await Promise.all([
    db.select().from(t.agents).where(eq(t.agents.tenantId, T)),
    db.select({ id: t.assets.id, name: t.assets.name, approved: t.assets.approved }).from(t.assets).where(eq(t.assets.tenantId, T)),
    db.select({ agentId: t.decisions.agentId, decision: t.decisions.decision, createdAt: t.decisions.createdAt }).from(t.decisions).where(eq(t.decisions.tenantId, T)),
  ]);
  const { trustOf } = await agentTrust(T);
  const names = new Map(assets.map((a) => [a.id, a]));
  const week = Date.now() - 7 * 86400_000;
  return { items: agents.map((g) => {
    const ds = decisions.filter((d) => d.agentId === g.id && new Date(d.createdAt).getTime() > week);
    return { ...g, model: g.modelId ? names.get(g.modelId) || null : null, application: g.applicationId ? names.get(g.applicationId) || null : null, trust: trustOf(g.id), activity7d: { total: ds.length, denied: ds.filter((d) => d.decision === "DENY").length, approval: ds.filter((d) => d.decision === "REQUIRE_APPROVAL").length } };
  }) };
});

route("GET", "/agents/:id", async ({ ctx, params }) => {
  const T = ctx.tenantId;
  const g = await getAgent(T, params.id);
  const [assets, decisions, findings, evLinks, events, policy, testRuns] = await Promise.all([
    db.select().from(t.assets).where(eq(t.assets.tenantId, T)),
    db.select().from(t.decisions).where(and(eq(t.decisions.tenantId, T), eq(t.decisions.agentId, g.id))).orderBy(desc(t.decisions.createdAt)).limit(50),
    db.select().from(t.findings).where(and(eq(t.findings.tenantId, T), eq(t.findings.assetId, g.id))),
    db.select().from(t.links).where(and(eq(t.links.tenantId, T), eq(t.links.toType, "asset"), eq(t.links.toId, g.id))),
    db.select().from(t.events).where(and(eq(t.events.tenantId, T), eq(t.events.agentId, g.id))).orderBy(desc(t.events.timestamp)).limit(30),
    g.policyId ? db.select().from(t.policies).where(and(eq(t.policies.tenantId, T), eq(t.policies.id, g.policyId))) : Promise.resolve([]),
    db.select().from(t.testRuns).where(and(eq(t.testRuns.tenantId, T), eq(t.testRuns.targetId, g.id))).orderBy(desc(t.testRuns.runAt)),
  ]);
  const { trustOf, weights, reviews } = await agentTrust(T);
  const names = new Map(assets.map((a) => [a.id, a]));
  const evIds = new Set(evLinks.filter((l) => l.fromType === "evidence").map((l) => l.fromId));
  const evidence = evIds.size ? (await db.select().from(t.evidence).where(eq(t.evidence.tenantId, T))).filter((e) => evIds.has(e.id)).sort((a, b) => b.collectedAt.localeCompare(a.collectedAt)) : [];
  const ref = (id: string) => ({ id, name: names.get(id)?.name || id, classification: names.get(id)?.classification, status: names.get(id)?.status || "missing" });
  return {
    agent: g, asset: names.get(g.id) || null, policy: policy[0] || null, trust: trustOf(g.id), weights, dimensions: TRUST_DIMENSIONS,
    reviews: reviews.filter((r) => r.agentId === g.id), model: g.modelId ? names.get(g.modelId) || null : null, application: g.applicationId ? names.get(g.applicationId) || null : null,
    tools: arr(g.approvedTools).map(ref), data: arr(g.authorizedData).map(ref), decisions, findings, evidence: evidence.slice(0, 30), events, testRuns,
  };
});

const AgentBody = z.object({
  name: str(), owner: str(100), purpose: str(500), applicationId: z.string().max(64).nullable().optional(), modelId: z.string().max(64).nullable().optional(),
  identity: str(200), permissions: z.array(z.string().max(40)).max(20).default([]), approvedTools: z.array(z.string().max(64)).max(30).default([]),
  authorizedData: z.array(z.string().max(64)).max(30).default([]), policyId: z.string().max(64).nullable().optional(),
  environment: z.enum(["production", "staging", "development"]), businessUnit: str(100), risk: z.enum(RISK).default("MEDIUM"),
});
export async function createAgent(ctx: Parameters<typeof requirePerm>[0], b: z.infer<typeof AgentBody>, demo = false) {
  const id = newId("AGT");
  const [model] = b.modelId ? await db.select().from(t.assets).where(and(eq(t.assets.tenantId, ctx.tenantId), eq(t.assets.id, b.modelId))) : [];
  await db.insert(t.assets).values({ tenantId: ctx.tenantId, id, name: b.name, type: "agent", provider: model?.provider || "Internal", platform: model?.platform || "Self-hosted", environment: b.environment, owner: b.owner, businessUnit: b.businessUnit, classification: "INTERNAL", risk: b.risk, policyIds: b.policyId ? [b.policyId] : [], source: demo ? "demo-experience" : "manual", demo });
  await db.insert(t.agents).values({ tenantId: ctx.tenantId, id, ...b, applicationId: b.applicationId ?? null, modelId: b.modelId ?? null, policyId: b.policyId ?? null, identityVerified: false, demo });
  const rels = [
    ...(b.applicationId ? [{ tenantId: ctx.tenantId, sourceId: b.applicationId, targetId: id, kind: "uses_agent" }] : []),
    ...(b.modelId ? [{ tenantId: ctx.tenantId, sourceId: id, targetId: b.modelId, kind: "invokes_model" }] : []),
    ...b.approvedTools.map((x) => ({ tenantId: ctx.tenantId, sourceId: id, targetId: x, kind: "calls_tool" })),
    ...b.authorizedData.map((x) => ({ tenantId: ctx.tenantId, sourceId: id, targetId: x, kind: "reads" })),
  ];
  if (rels.length) await db.insert(t.relationships).values(rels);
  const cor = newId("COR");
  await emitEvents(ctx, [{ sourceSystem: "ASSET_REGISTRY", eventType: "agent.registered", severity: "INFORMATIONAL", assetId: id, agentId: id, description: `Agent registered: ${b.name}`, correlationId: cor, simulated: demo }]);
  await audit(ctx, "agent.create", "agent", id, { name: b.name });
  return id;
}
route("POST", "/agents", async ({ ctx, req }) => {
  await requirePerm(ctx, "agents:write");
  const id = await createAgent(ctx, AgentBody.parse(await readJson(req)));
  return getAgent(ctx.tenantId, id);
});
route("PATCH", "/agents/:id", async ({ ctx, req, params }) => {
  await requirePerm(ctx, "agents:write", { type: "agent", id: params.id });
  const prev = await getAgent(ctx.tenantId, params.id);
  const b = AgentBody.partial().parse(await readJson(req));
  const identityChanged = b.identity && b.identity !== prev.identity;
  await db.update(t.agents).set({ ...b, ...(identityChanged ? { identityVerified: false } : {}), updatedAt: nowIso() }).where(and(eq(t.agents.tenantId, ctx.tenantId), eq(t.agents.id, params.id)));
  await db.update(t.assets).set({ ...(b.name ? { name: b.name } : {}), ...(b.owner ? { owner: b.owner } : {}), ...(b.policyId !== undefined ? { policyIds: b.policyId ? [b.policyId] : [] } : {}), updatedAt: nowIso() }).where(and(eq(t.assets.tenantId, ctx.tenantId), eq(t.assets.id, params.id)));
  const changed = Object.keys(b).filter((k) => JSON.stringify((prev as any)[k]) !== JSON.stringify((b as any)[k]));
  await emitEvents(ctx, [{ sourceSystem: "ASSET_REGISTRY", eventType: "agent.updated", severity: changed.includes("permissions") || changed.includes("authorizedData") ? "LOW" : "INFORMATIONAL", assetId: params.id, agentId: params.id, description: `Agent updated: ${prev.name} (${changed.join(", ")})${identityChanged ? " — identity must be re-verified" : ""}`, correlationId: newId("COR"), simulated: false }]);
  await audit(ctx, "agent.update", "agent", params.id, { changed });
  return getAgent(ctx.tenantId, params.id);
});

export async function verifyIdentity(ctx: Parameters<typeof requirePerm>[0], agentId: string, correlationId?: string) {
  const g = await getAgent(ctx.tenantId, agentId);
  // DEMO verification: format check only. Real verification requires a configured IdP connector (e.g. Entra ID).
  const ok = /^(svc-[a-z0-9-]+@(entra|aws-iam|okta)|github-app:[a-z0-9-]+)/i.test(g.identity);
  const cor = correlationId || newId("COR");
  const evidenceId = await addEvidence(ctx, { title: `Identity verification (SIMULATED): ${g.name}`, type: "identity_verification", sourceSystem: "SENTINEL", description: "Simulated IdP verification — format and registry check only.", content: { agentId, identity: g.identity, verified: ok, method: "SIMULATED format/registry check" }, correlationId: cor }, [{ type: "asset", id: agentId }, { type: "control", id: "NIST-800-53:IA-9" }]);
  await db.update(t.agents).set({ identityVerified: ok, updatedAt: nowIso() }).where(and(eq(t.agents.tenantId, ctx.tenantId), eq(t.agents.id, agentId)));
  await emitEvents(ctx, [{ sourceSystem: "SENTINEL", eventType: ok ? "identity.verified" : "identity.verification_failed", severity: ok ? "INFORMATIONAL" : "MEDIUM", assetId: agentId, agentId, description: `Workload identity ${g.identity} ${ok ? "verified" : "failed verification"} (simulated)`, correlationId: cor, evidenceReference: evidenceId }]);
  await audit(ctx, "agent.verify_identity", "agent", agentId, { ok });
  return { verified: ok, evidenceId, simulated: true };
}
route("POST", "/agents/:id/verify-identity", async ({ ctx, params }) => {
  await requirePerm(ctx, "settings:write", { type: "agent", id: params.id });
  return verifyIdentity(ctx, params.id);
});

const score = z.number().int().min(0).max(100);
const ReviewBody = z.object({ scores: z.object({ identity: score, privileges: score, dataAccess: score, runtime: score, auditability: score }), mandatoryFailures: z.array(z.string().max(200)).max(10).default([]), notes: z.string().max(2000).default("") });
route("POST", "/agents/:id/reviews", async ({ ctx, req, params }) => {
  await requirePerm(ctx, "agents:review", { type: "agent", id: params.id });
  const g = await getAgent(ctx.tenantId, params.id);
  const b = ReviewBody.parse(await readJson(req));
  const id = newId("REV");
  await db.insert(t.agentReviews).values({ tenantId: ctx.tenantId, id, agentId: g.id, reviewer: ctx.user.name, ...b });
  const { trustOf } = await agentTrust(ctx.tenantId);
  const tr = trustOf(g.id);
  const evidenceId = await addEvidence(ctx, { title: `Agent trust review: ${g.name}`, type: "review", sourceSystem: "SENTINEL", content: { reviewId: id, ...b, trust: { raw: tr.raw, effective: tr.effective, band: tr.band } }, simulated: false }, [{ type: "asset", id: g.id }]);
  await emitEvents(ctx, [{ sourceSystem: "SENTINEL", eventType: "agent.trust_reviewed", severity: tr.overridden ? "MEDIUM" : "INFORMATIONAL", assetId: g.id, agentId: g.id, description: `Trust review for ${g.name}: ${tr.effective} (${tr.band})`, correlationId: newId("COR"), evidenceReference: evidenceId, simulated: false }]);
  await audit(ctx, "agent.review", "agent", g.id, { trust: tr.effective });
  return { id, trust: tr };
});

// ---------------- Policies ----------------
const Decision = z.enum(["ALLOW", "DENY", "REQUIRE_APPROVAL"]);
const Rules = z.object({
  classificationDecisions: z.object({ PUBLIC: Decision, INTERNAL: Decision, CONFIDENTIAL: Decision, RESTRICTED: Decision }),
  requireVerifiedIdentity: z.boolean(), requireApprovedModel: z.boolean(), enforceToolAllowlist: z.boolean(), enforceDataAuthorization: z.boolean(),
  injectionAction: Decision, deniedOperations: z.array(z.string().max(40)).max(20), approvalOperations: z.array(z.string().max(40)).max(20),
  maxRequestChars: z.number().int().min(100).max(100000), maxRequestsPerHour: z.number().int().min(1).max(100000),
});
const PolicyBody = z.object({ name: str(), description: z.string().max(1000).default(""), status: z.enum(["active", "draft", "retired"]).default("active"), rules: Rules, controlIds: z.array(z.string().max(80)).max(30).default([]), changeNote: z.string().max(500).default("") });

route("GET", "/policies", async ({ ctx }) => {
  const T = ctx.tenantId;
  const [policies, versions, agents, decisions] = await Promise.all([
    db.select().from(t.policies).where(eq(t.policies.tenantId, T)),
    db.select().from(t.policyVersions).where(eq(t.policyVersions.tenantId, T)),
    db.select({ id: t.agents.id, name: t.agents.name, policyId: t.agents.policyId }).from(t.agents).where(eq(t.agents.tenantId, T)),
    db.select({ policyId: t.decisions.policyId, decision: t.decisions.decision }).from(t.decisions).where(eq(t.decisions.tenantId, T)),
  ]);
  return { items: policies.map((p) => ({ ...p, versions: versions.filter((v) => v.policyId === p.id).length, agents: agents.filter((a) => a.policyId === p.id), decisions: { total: decisions.filter((d) => d.policyId === p.id).length, denied: decisions.filter((d) => d.policyId === p.id && d.decision === "DENY").length } })) };
});
route("GET", "/policies/:id", async ({ ctx, params }) => {
  const T = ctx.tenantId;
  const [p] = await db.select().from(t.policies).where(and(eq(t.policies.tenantId, T), eq(t.policies.id, params.id)));
  if (!p) throw new HttpError(404, "Policy not found");
  const [versions, agents, exceptions] = await Promise.all([
    db.select().from(t.policyVersions).where(and(eq(t.policyVersions.tenantId, T), eq(t.policyVersions.policyId, p.id))).orderBy(desc(t.policyVersions.version)),
    db.select().from(t.agents).where(and(eq(t.agents.tenantId, T), eq(t.agents.policyId, p.id))),
    db.select().from(t.policyExceptions).where(and(eq(t.policyExceptions.tenantId, T), eq(t.policyExceptions.policyId, p.id))),
  ]);
  return { policy: p, versions, agents, exceptions };
});
route("POST", "/policies", async ({ ctx, req }) => {
  await requirePerm(ctx, "policies:write");
  const b = PolicyBody.parse(await readJson(req));
  const id = newId("POL");
  await db.insert(t.policies).values({ tenantId: ctx.tenantId, id, name: b.name, description: b.description, status: b.status, rules: b.rules, controlIds: b.controlIds, owner: ctx.user.name, version: 1, updatedBy: ctx.user.id });
  await db.insert(t.policyVersions).values({ tenantId: ctx.tenantId, policyId: id, version: 1, rules: b.rules, changeNote: b.changeNote || "Created", createdBy: ctx.user.id });
  await emitEvents(ctx, [{ sourceSystem: "ACCORD", eventType: "policy.created", severity: "INFORMATIONAL", policyId: id, policyVersion: 1, description: `Policy created: ${b.name}`, correlationId: newId("COR"), simulated: false }]);
  await audit(ctx, "policy.create", "policy", id);
  return { id };
});
route("PUT", "/policies/:id", async ({ ctx, req, params }) => {
  await requirePerm(ctx, "policies:write", { type: "policy", id: params.id });
  const [p] = await db.select().from(t.policies).where(and(eq(t.policies.tenantId, ctx.tenantId), eq(t.policies.id, params.id)));
  if (!p) throw new HttpError(404, "Policy not found");
  const b = PolicyBody.parse(await readJson(req));
  const version = p.version + 1;
  await db.update(t.policies).set({ name: b.name, description: b.description, status: b.status, rules: b.rules, controlIds: b.controlIds, version, updatedAt: nowIso(), updatedBy: ctx.user.id }).where(and(eq(t.policies.tenantId, ctx.tenantId), eq(t.policies.id, p.id)));
  await db.insert(t.policyVersions).values({ tenantId: ctx.tenantId, policyId: p.id, version, rules: b.rules, changeNote: b.changeNote || "Updated", createdBy: ctx.user.id });
  const cor = newId("COR");
  const evidenceId = await addEvidence(ctx, { title: `Policy change: ${b.name} v${version}`, type: "policy_change", sourceSystem: "ACCORD", content: { policyId: p.id, fromVersion: p.version, toVersion: version, before: p.rules, after: b.rules, changeNote: b.changeNote }, correlationId: cor, simulated: false }, b.controlIds.map((c) => ({ type: "control", id: c })));
  await emitEvents(ctx, [{ sourceSystem: "ACCORD", eventType: "policy.updated", severity: "LOW", policyId: p.id, policyVersion: version, description: `Policy ${p.id} updated to v${version}: ${b.changeNote || "updated"}`, correlationId: cor, evidenceReference: evidenceId, simulated: false }]);
  await audit(ctx, "policy.update", "policy", p.id, { version });
  return { id: p.id, version };
});

route("GET", "/exceptions", async ({ ctx }) => ({ items: await db.select().from(t.policyExceptions).where(eq(t.policyExceptions.tenantId, ctx.tenantId)).orderBy(desc(t.policyExceptions.createdAt)) }));
const ExcBody = z.object({ policyId: str(64), assetId: str(64), justification: str(1000), expiresAt: z.string().datetime().optional() });
route("POST", "/exceptions", async ({ ctx, req }) => {
  await requirePerm(ctx, "exceptions:request");
  const b = ExcBody.parse(await readJson(req));
  const id = newId("EXC");
  await db.insert(t.policyExceptions).values({ tenantId: ctx.tenantId, id, ...b, requestedBy: ctx.user.name, expiresAt: b.expiresAt || null });
  await emitEvents(ctx, [{ sourceSystem: "ACCORD", eventType: "exception.requested", severity: "LOW", assetId: b.assetId, policyId: b.policyId, description: `Policy exception requested for ${b.assetId}`, correlationId: newId("COR"), simulated: false }]);
  await audit(ctx, "exception.request", "exception", id);
  return { id };
});
route("POST", "/exceptions/:id/decide", async ({ ctx, req, params }) => {
  await requirePerm(ctx, "exceptions:decide", { type: "exception", id: params.id });
  const b = z.object({ decision: z.enum(["approved", "rejected"]) }).parse(await readJson(req));
  const [e] = await db.select().from(t.policyExceptions).where(and(eq(t.policyExceptions.tenantId, ctx.tenantId), eq(t.policyExceptions.id, params.id)));
  if (!e) throw new HttpError(404, "Exception not found");
  if (e.requestedBy === ctx.user.name) throw new HttpError(403, "Separation of duties: requesters cannot decide their own exception");
  await db.update(t.policyExceptions).set({ status: b.decision, approver: ctx.user.name }).where(and(eq(t.policyExceptions.tenantId, ctx.tenantId), eq(t.policyExceptions.id, e.id)));
  const evidenceId = await addEvidence(ctx, { title: `Policy exception ${b.decision}: ${e.id}`, type: "exception_decision", sourceSystem: "ACCORD", content: { ...e, decision: b.decision, approver: ctx.user.name }, simulated: false }, [{ type: "asset", id: e.assetId }]);
  await emitEvents(ctx, [{ sourceSystem: "ACCORD", eventType: `exception.${b.decision}`, severity: "LOW", assetId: e.assetId, policyId: e.policyId, description: `Policy exception ${e.id} ${b.decision}`, correlationId: newId("COR"), evidenceReference: evidenceId, simulated: false }]);
  await audit(ctx, "exception.decide", "exception", e.id, b);
  return { ok: true };
});

export { getAgent, AgentBody };
void addLinks;
