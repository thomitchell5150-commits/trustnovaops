import { z } from "zod";
import { and, eq, desc } from "drizzle-orm";
import { db, t } from "../../db/index.js";
import { route } from "../router.js";
import { readJson, HttpError } from "../http.js";
import { requirePerm, type Ctx } from "../auth.js";
import { audit } from "../audit.js";
import { emitEvents, addEvidence, addLinks } from "../records.js";
import { getSettings, resolveRefs } from "../data.js";
import { computeAssessment } from "../assurance.js";
import { FRAMEWORKS } from "../../shared/catalog.js";
import { newId, nowIso, arr, sha256 } from "../util.js";

const str = (max = 200) => z.string().trim().min(1).max(max);

// ---------------- Evidence ----------------
route("GET", "/evidence", async ({ ctx, url }) => {
  const q = Object.fromEntries(url.searchParams.entries());
  const [rows, links] = await Promise.all([
    db.select().from(t.evidence).where(eq(t.evidence.tenantId, ctx.tenantId)).orderBy(desc(t.evidence.collectedAt)),
    db.select().from(t.links).where(and(eq(t.links.tenantId, ctx.tenantId), eq(t.links.fromType, "evidence"))),
  ]);
  let items = rows.map((e) => ({ ...e, content: undefined, links: links.filter((l) => l.fromId === e.id).map((l) => ({ type: l.toType, id: l.toId })) }));
  if (q.type) items = items.filter((e) => e.type === q.type);
  if (q.source) items = items.filter((e) => e.sourceSystem === q.source);
  if (q.control) items = items.filter((e) => e.links.some((l) => l.type === "control" && l.id === q.control));
  if (q.asset) items = items.filter((e) => e.links.some((l) => l.type === "asset" && l.id === q.asset));
  if (q.correlation) items = items.filter((e) => e.correlationId === q.correlation);
  if (q.q) { const s = q.q.toLowerCase(); items = items.filter((e) => [e.id, e.title, e.description].some((v) => v.toLowerCase().includes(s))); }
  return { items: items.slice(0, 500), total: items.length };
});
route("GET", "/evidence/:id", async ({ ctx, params }) => {
  const [e] = await db.select().from(t.evidence).where(and(eq(t.evidence.tenantId, ctx.tenantId), eq(t.evidence.id, params.id)));
  if (!e) throw new HttpError(404, "Evidence not found");
  const [out, inbound] = await Promise.all([
    db.select().from(t.links).where(and(eq(t.links.tenantId, ctx.tenantId), eq(t.links.fromType, "evidence"), eq(t.links.fromId, e.id))),
    db.select().from(t.links).where(and(eq(t.links.tenantId, ctx.tenantId), eq(t.links.toType, "evidence"), eq(t.links.toId, e.id))),
  ]);
  const refs = await resolveRefs(ctx.tenantId, [...out.map((l) => ({ type: l.toType, id: l.toId })), ...inbound.map((l) => ({ type: l.fromType, id: l.fromId }))]);
  const recomputed = sha256(e.content);
  return { evidence: e, integrity: { stored: e.sha256, recomputed, intact: recomputed === e.sha256 }, links: [...out.map((l) => ({ type: l.toType, id: l.toId, record: refs[`${l.toType}:${l.toId}`] || null })), ...inbound.map((l) => ({ type: l.fromType, id: l.fromId, record: refs[`${l.fromType}:${l.fromId}`] || null }))] };
});
route("POST", "/evidence", async ({ ctx, req }) => {
  await requirePerm(ctx, "evidence:write");
  const b = z.object({ title: str(), type: z.enum(["attestation", "document", "configuration", "screenshot", "analyst_note", "assessment"]), description: z.string().max(4000).default(""), content: z.record(z.string(), z.any()).default({}), controlIds: z.array(z.string().max(80)).max(30).default([]), assetIds: z.array(z.string().max(64)).max(30).default([]) }).parse(await readJson(req));
  const id = await addEvidence(ctx, { title: b.title, type: b.type, sourceSystem: "ACCORD", description: b.description, content: b.content, simulated: false }, [...b.controlIds.map((c) => ({ type: "control", id: c })), ...b.assetIds.map((a) => ({ type: "asset", id: a }))]);
  await emitEvents(ctx, [{ sourceSystem: "ACCORD", eventType: "evidence.collected", severity: "INFORMATIONAL", description: `Evidence ${id} added: ${b.title}`, correlationId: newId("COR"), evidenceReference: id, simulated: false }]);
  await audit(ctx, "evidence.create", "evidence", id);
  return { id };
});
route("POST", "/evidence/:id/links", async ({ ctx, req, params }) => {
  await requirePerm(ctx, "evidence:write");
  const b = z.object({ type: z.enum(["control", "asset", "finding", "risk"]), id: str(80) }).parse(await readJson(req));
  const [e] = await db.select().from(t.evidence).where(and(eq(t.evidence.tenantId, ctx.tenantId), eq(t.evidence.id, params.id)));
  if (!e) throw new HttpError(404, "Evidence not found");
  await addLinks(ctx, [{ fromType: "evidence", fromId: e.id, toType: b.type, toId: b.id }]);
  await audit(ctx, "evidence.link", "evidence", e.id, b);
  return { ok: true };
});

// ---------------- Controls & frameworks ----------------
route("GET", "/controls", async ({ ctx, url }) => {
  const fw = url.searchParams.get("framework");
  const [controls, links, findings, risks] = await Promise.all([
    db.select().from(t.controls).where(eq(t.controls.tenantId, ctx.tenantId)),
    db.select().from(t.links).where(and(eq(t.links.tenantId, ctx.tenantId), eq(t.links.toType, "control"))),
    db.select({ id: t.findings.id, controlIds: t.findings.controlIds, status: t.findings.status }).from(t.findings).where(eq(t.findings.tenantId, ctx.tenantId)),
    db.select({ id: t.risks.id, controlIds: t.risks.controlIds }).from(t.risks).where(eq(t.risks.tenantId, ctx.tenantId)),
  ]);
  return { items: controls.filter((c) => !fw || c.framework === fw).map((c) => ({ ...c, evidenceCount: links.filter((l) => l.toId === c.id).length, openFindings: findings.filter((f) => f.status !== "closed" && arr(f.controlIds).includes(c.id)).length, risks: risks.filter((r) => arr(r.controlIds).includes(c.id)).map((r) => r.id) })) };
});
route("GET", "/controls/:id", async ({ ctx, params }) => {
  const T = ctx.tenantId;
  const [c] = await db.select().from(t.controls).where(and(eq(t.controls.tenantId, T), eq(t.controls.id, params.id)));
  if (!c) throw new HttpError(404, "Control not found");
  const [links, findings, risks, assets] = await Promise.all([
    db.select().from(t.links).where(and(eq(t.links.tenantId, T), eq(t.links.toType, "control"), eq(t.links.toId, c.id))),
    db.select().from(t.findings).where(eq(t.findings.tenantId, T)),
    db.select().from(t.risks).where(eq(t.risks.tenantId, T)),
    db.select({ id: t.assets.id, name: t.assets.name, type: t.assets.type }).from(t.assets).where(eq(t.assets.tenantId, T)),
  ]);
  const refs = await resolveRefs(T, links.map((l) => ({ type: "evidence", id: l.fromId })));
  return { control: c, evidence: links.map((l) => refs[`evidence:${l.fromId}`]).filter(Boolean).map((e: any) => ({ ...e, content: undefined })), findings: findings.filter((f) => arr(f.controlIds).includes(c.id)), risks: risks.filter((r) => arr(r.controlIds).includes(c.id)), assets: assets.filter((a) => arr(c.assetIds).includes(a.id)), note: "Evidence supports but does not by itself prove compliance." };
});
route("PATCH", "/controls/:id", async ({ ctx, req, params }) => {
  await requirePerm(ctx, "governance:write", { type: "control", id: params.id });
  const b = z.object({ status: z.enum(["implemented", "partially_implemented", "not_implemented", "not_assessed"]).optional(), mappingStatus: z.enum(["VERIFIED", "PROPOSED", "NOT ASSESSED"]).optional(), owner: z.string().max(100).optional(), applicable: z.boolean().optional(), assetIds: z.array(z.string().max(64)).max(50).optional() }).parse(await readJson(req));
  const r = await db.update(t.controls).set({ ...b, lastAssessedAt: nowIso() }).where(and(eq(t.controls.tenantId, ctx.tenantId), eq(t.controls.id, params.id))).returning();
  if (!r.length) throw new HttpError(404, "Control not found");
  await emitEvents(ctx, [{ sourceSystem: "ACCORD", eventType: "control.assessed", severity: "INFORMATIONAL", description: `Control ${params.id} updated (${Object.keys(b).join(", ")})`, correlationId: newId("COR"), simulated: false }]);
  await audit(ctx, "control.update", "control", params.id, b);
  return r[0];
});
route("GET", "/frameworks", async ({ ctx }) => {
  const [controls, links, settings] = await Promise.all([
    db.select().from(t.controls).where(eq(t.controls.tenantId, ctx.tenantId)),
    db.select().from(t.links).where(and(eq(t.links.tenantId, ctx.tenantId), eq(t.links.toType, "control"))),
    getSettings(ctx.tenantId),
  ]);
  const ev = new Set(links.map((l) => l.toId));
  return { items: FRAMEWORKS.map((f) => {
    const cs = controls.filter((c) => c.framework === f.key);
    const n = cs.length || 1;
    return { ...f, applicable: (settings.frameworkScope as any)?.[f.key] ?? f.defaultApplicable, controls: cs.length, implemented: Math.round((cs.filter((c) => c.status === "implemented").length / n) * 100), evidenced: Math.round((cs.filter((c) => ev.has(c.id)).length / n) * 100), verified: cs.filter((c) => c.mappingStatus === "VERIFIED").length, proposed: cs.filter((c) => c.mappingStatus === "PROPOSED").length, notAssessed: cs.filter((c) => c.mappingStatus === "NOT ASSESSED").length };
  }) };
});
route("PUT", "/frameworks/:key", async ({ ctx, req, params }) => {
  await requirePerm(ctx, "governance:write");
  const { applicable } = z.object({ applicable: z.boolean() }).parse(await readJson(req));
  if (!FRAMEWORKS.some((f) => f.key === params.key)) throw new HttpError(404, "Unknown framework");
  const s = await getSettings(ctx.tenantId);
  const scope = { ...(s.frameworkScope as Record<string, boolean>), [params.key]: applicable };
  await db.update(t.tenantSettings).set({ frameworkScope: scope, updatedAt: nowIso(), updatedBy: ctx.user.id }).where(eq(t.tenantSettings.tenantId, ctx.tenantId));
  await db.update(t.controls).set({ applicable }).where(and(eq(t.controls.tenantId, ctx.tenantId), eq(t.controls.framework, params.key)));
  await audit(ctx, "framework.scope", "framework", params.key, { applicable });
  return { ok: true };
});

// ---------------- Risk register ----------------
const lvl = z.number().int().min(1).max(5);
const RiskBody = z.object({ title: str(), description: z.string().max(2000).default(""), category: str(60), likelihood: lvl, impact: lvl, residualLikelihood: lvl, residualImpact: lvl, treatment: z.enum(["mitigate", "accept", "transfer", "avoid"]), owner: str(100), status: z.enum(["open", "monitoring", "closed"]).default("open"), businessUnit: str(100), assetIds: z.array(z.string().max(64)).max(30).default([]), controlIds: z.array(z.string().max(80)).max(30).default([]) });
route("GET", "/risks", async ({ ctx }) => ({ items: await db.select().from(t.risks).where(eq(t.risks.tenantId, ctx.tenantId)) }));
route("POST", "/risks", async ({ ctx, req }) => {
  await requirePerm(ctx, "governance:write");
  const b = RiskBody.parse(await readJson(req));
  const id = newId("RSK");
  await db.insert(t.risks).values({ tenantId: ctx.tenantId, id, ...b });
  await emitEvents(ctx, [{ sourceSystem: "ACCORD", eventType: "risk.created", severity: b.likelihood * b.impact >= 15 ? "HIGH" : "LOW", description: `Risk ${id} registered: ${b.title}`, correlationId: newId("COR"), simulated: false }]);
  await audit(ctx, "risk.create", "risk", id);
  return { id };
});
route("PATCH", "/risks/:id", async ({ ctx, req, params }) => {
  await requirePerm(ctx, "governance:write");
  const b = RiskBody.partial().parse(await readJson(req));
  const r = await db.update(t.risks).set({ ...b, updatedAt: nowIso() }).where(and(eq(t.risks.tenantId, ctx.tenantId), eq(t.risks.id, params.id))).returning();
  if (!r.length) throw new HttpError(404, "Risk not found");
  await audit(ctx, "risk.update", "risk", params.id, b);
  return r[0];
});

// ---------------- Mission Assurance ----------------
route("GET", "/assessments", async ({ ctx }) => {
  const [rows, assets] = await Promise.all([db.select().from(t.assessments).where(eq(t.assessments.tenantId, ctx.tenantId)).orderBy(desc(t.assessments.updatedAt)), db.select({ id: t.assets.id, name: t.assets.name, type: t.assets.type }).from(t.assets).where(eq(t.assets.tenantId, ctx.tenantId))]);
  const m = new Map(assets.map((a) => [a.id, a]));
  return { items: rows.map((r) => ({ ...r, asset: m.get(r.assetId) || null })) };
});
route("GET", "/assessments/:id", async ({ ctx, params }) => {
  const [a] = await db.select().from(t.assessments).where(and(eq(t.assessments.tenantId, ctx.tenantId), eq(t.assessments.id, params.id)));
  if (!a) throw new HttpError(404, "Assessment not found");
  const [reviews, live] = await Promise.all([db.select().from(t.assessmentReviews).where(and(eq(t.assessmentReviews.tenantId, ctx.tenantId), eq(t.assessmentReviews.assessmentId, a.id))).orderBy(desc(t.assessmentReviews.createdAt)), computeAssessment(ctx.tenantId, a.assetId)]);
  return { assessment: a, reviews, live: { readiness: live.readiness, residualRisk: live.residualRisk, openFindings: live.openFindings, scope: live.scope, drift: live.readiness !== a.readiness } };
});
route("POST", "/assessments", async ({ ctx, req }) => {
  await requirePerm(ctx, "assurance:assess");
  const b = z.object({ assetId: str(64), name: z.string().max(200).optional() }).parse(await readJson(req));
  const c = await computeAssessment(ctx.tenantId, b.assetId);
  const id = newId("ASM");
  const [asset] = await db.select().from(t.assets).where(and(eq(t.assets.tenantId, ctx.tenantId), eq(t.assets.id, b.assetId)));
  await db.insert(t.assessments).values({ tenantId: ctx.tenantId, id, name: b.name || `${asset.name} deployment readiness`, assetId: b.assetId, dimensions: c.dimensions, gaps: c.gaps, conditions: c.conditions, requiredApprovals: c.requiredApprovals, readiness: c.readiness, residualRisk: c.residualRisk, createdBy: ctx.user.id });
  await emitEvents(ctx, [{ sourceSystem: "MISSION_ASSURANCE", eventType: "assessment.submitted", severity: "INFORMATIONAL", assetId: b.assetId, description: `Trust assessment ${id} created: readiness ${c.readiness}, residual ${c.residualRisk}`, correlationId: newId("COR"), simulated: false }]);
  await audit(ctx, "assessment.create", "assessment", id);
  return { id };
});
route("POST", "/assessments/:id/recompute", async ({ ctx, params }) => {
  await requirePerm(ctx, "assurance:assess");
  const [a] = await db.select().from(t.assessments).where(and(eq(t.assessments.tenantId, ctx.tenantId), eq(t.assessments.id, params.id)));
  if (!a) throw new HttpError(404, "Assessment not found");
  const c = await computeAssessment(ctx.tenantId, a.assetId);
  await db.update(t.assessments).set({ version: a.version + 1, dimensions: c.dimensions, gaps: c.gaps, conditions: c.conditions, requiredApprovals: c.requiredApprovals, readiness: c.readiness, residualRisk: c.residualRisk, status: "PENDING REVIEW", reviewer: null, reviewedAt: null, reviewVersion: null, createdBy: ctx.user.id, updatedAt: nowIso() }).where(and(eq(t.assessments.tenantId, ctx.tenantId), eq(t.assessments.id, a.id)));
  await audit(ctx, "assessment.recompute", "assessment", a.id, { version: a.version + 1 });
  return { version: a.version + 1, readiness: c.readiness };
});
route("POST", "/assessments/:id/review", async ({ ctx, req, params }) => {
  await requirePerm(ctx, "assurance:decide", { type: "assessment", id: params.id });
  const b = z.object({ decision: z.enum(["APPROVED", "CONDITIONALLY APPROVED", "REJECTED"]), rationale: str(4000), conditions: z.array(z.string().max(300)).max(20).default([]), version: z.number().int() }).parse(await readJson(req));
  const [a] = await db.select().from(t.assessments).where(and(eq(t.assessments.tenantId, ctx.tenantId), eq(t.assessments.id, params.id)));
  if (!a) throw new HttpError(404, "Assessment not found");
  if (a.status !== "PENDING REVIEW") throw new HttpError(409, "Assessment is not pending review. Recompute to start a new review version.");
  if (b.version !== a.version) throw new HttpError(409, "Assessment changed since you opened it. Reload and review the latest version.");
  if (a.createdBy === ctx.user.id) throw new HttpError(403, "Separation of duties: the assessor cannot make the final decision");
  if (b.decision === "CONDITIONALLY APPROVED" && !b.conditions.length) throw new HttpError(400, "Conditional approval requires at least one condition");
  const cor = newId("COR");
  const evidenceId = await addEvidence(ctx, { title: `Mission Assurance decision: ${b.decision} — ${a.name}`, type: "approval_record", sourceSystem: "MISSION_ASSURANCE", content: { assessmentId: a.id, version: a.version, decision: b.decision, rationale: b.rationale, conditions: b.conditions, reviewer: ctx.user.id, reviewerRole: ctx.user.role, readiness: a.readiness, residualRisk: a.residualRisk, humanDecision: true }, correlationId: cor, simulated: false }, [{ type: "asset", id: a.assetId }, { type: "control", id: "NIST-AI-600-1:Human-AI Configuration" }, { type: "control", id: "ISO-42001:6.1.4" }]);
  await db.insert(t.assessmentReviews).values({ tenantId: ctx.tenantId, assessmentId: a.id, assessmentVersion: a.version, decision: b.decision, reviewer: ctx.user.name, reviewerRole: ctx.user.role, rationale: b.rationale, conditions: b.conditions, evidenceId });
  await db.update(t.assessments).set({ status: b.decision, reviewer: ctx.user.name, reviewedAt: nowIso(), reviewVersion: a.version, conditions: b.decision === "CONDITIONALLY APPROVED" ? b.conditions : a.conditions, evidenceIds: [...arr(a.evidenceIds), evidenceId], updatedAt: nowIso() }).where(and(eq(t.assessments.tenantId, ctx.tenantId), eq(t.assessments.id, a.id)));
  await emitEvents(ctx, [{ sourceSystem: "MISSION_ASSURANCE", eventType: "assessment.decided", severity: b.decision === "REJECTED" ? "MEDIUM" : "INFORMATIONAL", assetId: a.assetId, description: `${a.name}: ${b.decision} by ${ctx.user.name} (v${a.version})`, correlationId: cor, evidenceReference: evidenceId, simulated: false }]);
  await audit(ctx, "assessment.decide", "assessment", a.id, { decision: b.decision, version: a.version });
  return { ok: true, evidenceId };
});

// ---------------- Connectors ----------------
import { CONNECTOR_CATALOG } from "../../shared/catalog.js";
const envSet = (keys: readonly string[]) => keys.every((k) => Boolean(process.env[k]));
async function healthCheck(id: string): Promise<{ ok: boolean; detail: string }> {
  const e = process.env;
  const go = async (url: string, init: RequestInit = {}) => { const r = await fetch(url, { ...init, signal: AbortSignal.timeout(8000) }); return { ok: r.ok, detail: `HTTP ${r.status}` }; };
  switch (id) {
    case "openai": return go("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${e.OPENAI_API_KEY}` } });
    case "anthropic": return go("https://api.anthropic.com/v1/models", { headers: { "x-api-key": e.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01" } });
    case "github": return go("https://api.github.com/user", { headers: { Authorization: `Bearer ${e.GITHUB_TOKEN}`, "User-Agent": "secure-ai-factory-healthcheck" } });
    case "splunk": return go(`${e.SPLUNK_HEC_URL!.replace(/\/$/, "")}/services/collector/health`, { headers: { Authorization: `Splunk ${e.SPLUNK_HEC_TOKEN}` } });
    case "servicenow": return go(`https://${e.SERVICENOW_INSTANCE}.service-now.com/api/now/table/sys_user?sysparm_limit=1`, { headers: { Authorization: `Basic ${Buffer.from(`${e.SERVICENOW_USER}:${e.SERVICENOW_PASSWORD}`).toString("base64")}`, Accept: "application/json" } });
    case "azure": case "entra-id": {
      const p = id === "azure" ? "AZURE" : "ENTRA";
      return go(`https://login.microsoftonline.com/${e[`${p}_TENANT_ID`]}/oauth2/v2.0/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "client_credentials", client_id: e[`${p}_CLIENT_ID`]!, client_secret: e[`${p}_CLIENT_SECRET`]!, scope: id === "azure" ? "https://management.azure.com/.default" : "https://graph.microsoft.com/.default" }) });
    }
    default: return { ok: false, detail: "Health check not implemented for this connector" };
  }
}
route("GET", "/connectors", async ({ ctx }) => {
  const [rows, settings] = await Promise.all([db.select().from(t.connectors).where(eq(t.connectors.tenantId, ctx.tenantId)), getSettings(ctx.tenantId)]);
  return { items: CONNECTOR_CATALOG.map((c) => {
    const row = rows.find((r) => r.id === c.id);
    const configured = envSet(c.env);
    let status = configured ? "CONFIGURED" : settings.demoMode ? "DEMO" : "NOT CONFIGURED";
    if (configured && row && ["CONNECTED", "ERROR"].includes(row.status)) status = row.status;
    return { ...c, env: c.env.map((k) => ({ name: k, set: Boolean(process.env[k]) })), status, lastSyncAt: status === "CONNECTED" ? row?.lastSyncAt : null, lastCheckAt: row?.lastCheckAt || null, lastError: status === "ERROR" ? row?.lastError : null, demoNote: status === "DEMO" ? "Synthetic inventory shown; no credentials configured." : null };
  }) };
});
route("POST", "/connectors/:id/test", async ({ ctx, params }) => {
  await requirePerm(ctx, "connectors:manage", { type: "connector", id: params.id });
  const c = CONNECTOR_CATALOG.find((x) => x.id === params.id);
  if (!c) throw new HttpError(404, "Unknown connector");
  if (!envSet(c.env)) throw new HttpError(409, `Not configured. Set environment variables: ${c.env.join(", ")}`);
  let res: { ok: boolean; detail: string };
  try { res = c.healthCheck ? await healthCheck(c.id) : { ok: false, detail: "Health check not implemented; status remains CONFIGURED" }; } catch (e: any) { res = { ok: false, detail: e?.name === "TimeoutError" ? "Timed out" : "Network error" }; }
  const status = res.ok ? "CONNECTED" : c.healthCheck ? "ERROR" : "CONFIGURED";
  await db.insert(t.connectors).values({ tenantId: ctx.tenantId, id: c.id, status, lastCheckAt: nowIso(), lastSyncAt: res.ok ? nowIso() : null, lastError: res.ok ? null : res.detail }).onConflictDoUpdate({ target: [t.connectors.tenantId, t.connectors.id], set: { status, lastCheckAt: nowIso(), ...(res.ok ? { lastSyncAt: nowIso() } : {}), lastError: res.ok ? null : res.detail } });
  await audit(ctx, "connector.test", "connector", c.id, { status, detail: res.detail }, res.ok ? "success" : "failure");
  return { status, detail: res.detail };
});

// ---------------- Users, settings, audit ----------------
import { ROLES } from "../../shared/rbac.js";
route("GET", "/users", async ({ ctx }) => {
  const rows = await db.select().from(t.users).where(eq(t.users.tenantId, ctx.tenantId));
  const full = ["administrator", "security_administrator"].includes(ctx.user.role);
  return { items: rows.map((u) => (full ? { ...u, oidcSubject: undefined } : { id: u.id, name: u.name, role: u.role, status: u.status })) };
});
route("POST", "/users", async ({ ctx, req }) => {
  await requirePerm(ctx, "users:manage");
  const b = z.object({ email: z.string().email().max(200), name: str(100), role: z.enum(ROLES), businessUnit: z.string().max(100).optional() }).parse(await readJson(req));
  const id = newId("USR");
  await db.insert(t.users).values({ tenantId: ctx.tenantId, id, ...b, email: b.email.toLowerCase(), authProvider: "oidc" });
  await audit(ctx, "user.create", "user", id, { role: b.role });
  return { id };
});
route("PATCH", "/users/:id", async ({ ctx, req, params }) => {
  await requirePerm(ctx, "users:manage", { type: "user", id: params.id });
  const b = z.object({ role: z.enum(ROLES).optional(), status: z.enum(["active", "disabled"]).optional() }).parse(await readJson(req));
  if (params.id === ctx.user.id && (b.status === "disabled" || (b.role && b.role !== "administrator"))) throw new HttpError(409, "You cannot remove your own administrator access");
  const r = await db.update(t.users).set(b).where(and(eq(t.users.tenantId, ctx.tenantId), eq(t.users.id, params.id))).returning();
  if (!r.length) throw new HttpError(404, "User not found");
  await audit(ctx, "user.update", "user", params.id, b);
  return { ok: true };
});
route("GET", "/settings", async ({ ctx }) => getSettings(ctx.tenantId));
route("PUT", "/settings", async ({ ctx, req }) => {
  await requirePerm(ctx, "settings:write");
  const w = z.number().int().min(0).max(100);
  const b = z.object({ trustWeights: z.object({ identity: w, privileges: w, dataAccess: w, runtime: w, auditability: w }).optional(), realTargetTestingEnabled: z.boolean().optional() }).parse(await readJson(req));
  if (b.trustWeights && Object.values(b.trustWeights).reduce((s, x) => s + x, 0) !== 100) throw new HttpError(400, "Trust weights must sum to 100");
  if (b.realTargetTestingEnabled !== undefined) await requirePerm(ctx, "tests:real_target");
  await db.update(t.tenantSettings).set({ ...b, updatedAt: nowIso(), updatedBy: ctx.user.id }).where(eq(t.tenantSettings.tenantId, ctx.tenantId));
  await audit(ctx, "settings.update", "settings", ctx.tenantId, b);
  return getSettings(ctx.tenantId);
});
route("GET", "/audit", async ({ ctx, url }) => {
  await requirePerm(ctx, "audit:read");
  const q = Object.fromEntries(url.searchParams.entries());
  let rows = await db.select().from(t.auditLogs).where(eq(t.auditLogs.tenantId, ctx.tenantId)).orderBy(desc(t.auditLogs.createdAt)).limit(1000);
  if (q.action) rows = rows.filter((r) => r.action.includes(q.action));
  if (q.actor) rows = rows.filter((r) => r.actorId === q.actor);
  if (q.outcome) rows = rows.filter((r) => r.outcome === q.outcome);
  return { items: rows.slice(0, 500), total: rows.length };
});

export type { Ctx };
