import { z } from "zod";
import { and, eq, desc, inArray } from "drizzle-orm";
import { db, t } from "../../db/index.js";
import { route } from "../router.js";
import { readJson, HttpError } from "../http.js";
import { requirePerm, type Ctx } from "../auth.js";
import { audit } from "../audit.js";
import { evaluate } from "../engine.js";
import { scanContent } from "../redact.js";
import { emitEvents, addEvidence, addLinks, addActivity } from "../records.js";
import { loadCore, getSettings, resolveRefs } from "../data.js";
import { postureChecks, postureScores, runPostureAssessment, loadRegistry } from "../posture.js";
import { runTest } from "../testing.js";
import { TEST_CATALOG } from "../../shared/catalog.js";
import { newId, nowIso, arr, maxClass, SEVERITIES, CLASSIFICATIONS } from "../util.js";

const str = (max = 200) => z.string().trim().min(1).max(max);
const Sev = z.enum(SEVERITIES);

// ---------------- SENTINEL gateway ----------------
export const GatewayBody = z.object({
  agentId: str(64), userId: z.string().max(64).optional(), modelId: z.string().max(64).optional(), dataSourceId: z.string().max(64).optional(),
  operation: z.string().trim().min(1).max(40).regex(/^[a-z_]+$/), tool: z.string().max(64).optional(), request: z.string().min(1).max(20000), document: z.string().max(50000).optional(),
  simulateUnverifiedIdentity: z.boolean().optional(),
});
route("POST", "/gateway/evaluate", async ({ ctx, req }) => {
  await requirePerm(ctx, "gateway:evaluate");
  const b = GatewayBody.parse(await readJson(req));
  if (b.userId && b.userId !== ctx.user.id) await requirePerm(ctx, "gateway:approve"); // acting on behalf of another user needs elevated rights
  const r = await evaluate(ctx, b, { source: "console" });
  await audit(ctx, "gateway.evaluate", "decision", r.decisionId, { decision: r.decision, agent: b.agentId });
  return r;
}, { limit: 40 });

route("GET", "/gateway/decisions", async ({ ctx, url }) => {
  const q = Object.fromEntries(url.searchParams.entries());
  const conds = [eq(t.decisions.tenantId, ctx.tenantId)];
  if (q.agent) conds.push(eq(t.decisions.agentId, q.agent));
  if (q.decision) conds.push(eq(t.decisions.decision, q.decision));
  if (q.approval) conds.push(eq(t.decisions.approvalStatus, q.approval));
  const rows = await db.select().from(t.decisions).where(and(...conds)).orderBy(desc(t.decisions.createdAt)).limit(Math.min(500, Number(q.limit) || 200));
  return { items: rows };
});
route("GET", "/gateway/decisions/:id", async ({ ctx, params }) => {
  const [d] = await db.select().from(t.decisions).where(and(eq(t.decisions.tenantId, ctx.tenantId), eq(t.decisions.id, params.id)));
  if (!d) throw new HttpError(404, "Decision not found");
  const events = await db.select().from(t.events).where(and(eq(t.events.tenantId, ctx.tenantId), eq(t.events.correlationId, d.correlationId)));
  return { decision: d, events };
});
for (const action of ["approve", "reject"] as const) {
  route("POST", `/gateway/decisions/:id/${action}`, async ({ ctx, req, params }) => {
    await requirePerm(ctx, "gateway:approve", { type: "decision", id: params.id });
    const { note } = z.object({ note: z.string().max(1000).default("") }).parse(await readJson(req));
    const [d] = await db.select().from(t.decisions).where(and(eq(t.decisions.tenantId, ctx.tenantId), eq(t.decisions.id, params.id)));
    if (!d) throw new HttpError(404, "Decision not found");
    if (d.decision !== "REQUIRE_APPROVAL" || d.approvalStatus !== "pending") throw new HttpError(409, "Decision is not awaiting approval");
    if (d.userId === ctx.user.id) throw new HttpError(403, "Separation of duties: you cannot approve your own request");
    const approved = action === "approve";
    const executionResult = approved ? `SIMULATED: '${d.operation}' executed after approval by ${ctx.user.name}.` : `Not executed — rejected by ${ctx.user.name}.`;
    await db.update(t.decisions).set({ approvalStatus: approved ? "approved" : "rejected", approvedBy: ctx.user.id, executed: approved, executionResult }).where(and(eq(t.decisions.tenantId, ctx.tenantId), eq(t.decisions.id, d.id)));
    const evidenceId = await addEvidence(ctx, { title: `Human approval ${approved ? "granted" : "rejected"}: ${d.id}`, type: "approval_record", sourceSystem: "SENTINEL", content: { decisionId: d.id, approver: ctx.user.id, approverRole: ctx.user.role, note, policyId: d.policyId, policyVersion: d.policyVersion }, correlationId: d.correlationId }, [{ type: "decision", id: d.id }, { type: "control", id: "NIST-AI-600-1:Human-AI Configuration" }, ...(d.agentId ? [{ type: "asset", id: d.agentId }] : [])]);
    await emitEvents(ctx, [{ sourceSystem: "SENTINEL", eventType: approved ? "policy.approval_granted" : "policy.approval_rejected", severity: "LOW", assetId: d.dataSourceId || d.agentId, agentId: d.agentId, policyId: d.policyId, policyVersion: d.policyVersion, decision: approved ? "ALLOW" : "DENY", description: `${approved ? "Approved" : "Rejected"} ${d.operation} request ${d.id} by ${ctx.user.name}`, correlationId: d.correlationId, evidenceReference: evidenceId }]);
    await audit(ctx, `gateway.${action}`, "decision", d.id, { note });
    return { ok: true, executionResult, evidenceId };
  });
}

// ---------------- WARDEN ----------------
route("POST", "/warden/classify", async ({ ctx, req }) => {
  await requirePerm(ctx, "read");
  const { text } = z.object({ text: z.string().min(1).max(50000) }).parse(await readJson(req));
  const s = scanContent(text);
  return { classification: s.classification, labels: s.labels, counts: s.counts, redacted: s.redacted, persisted: false };
}, { limit: 60 });

const SAMPLE: Record<string, string> = {
  PII: "Employee Jane Roe, SSN 987-65-4320, jane.roe@example.com, phone (555) 010-2233",
  FINANCIAL: "Payroll account 4411223344 routing; card 4111 1111 1111 1111",
  PHI: "MRN 0048213 diagnosis: E11.9 type 2 diabetes",
  CUI: "CUI // Program specification — EXPORT CONTROLLED",
  SECRET: "password=Winter2025! api key sk-live_abcdefghijklmnop1234",
};
route("POST", "/warden/scan/:assetId", async ({ ctx, params }) => {
  await requirePerm(ctx, "warden:scan", { type: "asset", id: params.assetId });
  const [a] = await db.select().from(t.assets).where(and(eq(t.assets.tenantId, ctx.tenantId), eq(t.assets.id, params.assetId)));
  if (!a) throw new HttpError(404, "Asset not found");
  if (!["data_source", "rag_pipeline"].includes(a.type)) throw new HttpError(400, "Only data sources and RAG pipelines can be scanned");
  const contains = arr((a.attributes as any)?.contains);
  const sample = contains.map((c) => SAMPLE[c] || "").join("\n") || "Quarterly product overview for public release.";
  const scan = scanContent(sample);
  const cls = maxClass(a.classification, scan.classification);
  const id = newId("SCN"), cor = newId("COR");
  const evidenceId = await addEvidence(ctx, { title: `WARDEN classification scan: ${a.name}`, type: "scan_result", sourceSystem: "WARDEN", content: { scanId: id, asset: a.id, classification: cls, detections: scan.counts, labels: scan.labels, sampleRedacted: scan.redacted, synthetic: true }, correlationId: cor }, [{ type: "asset", id: a.id }, { type: "control", id: "ISO-42001:Annex A.7" }]);
  const [eventId] = await emitEvents(ctx, [{ sourceSystem: "WARDEN", eventType: "scan.completed", severity: cls === "RESTRICTED" ? "LOW" : "INFORMATIONAL", assetId: a.id, description: `WARDEN scan of ${a.name}: ${cls}${scan.labels.length ? ` (${scan.labels.join(", ")})` : ""} — synthetic sample`, correlationId: cor, evidenceReference: evidenceId }]);
  await db.insert(t.wardenScans).values({ tenantId: ctx.tenantId, id, assetId: a.id, classification: cls, detections: scan.counts, sampleRedacted: scan.redacted, eventId, scannedBy: ctx.user.id });
  if (cls !== a.classification) {
    await db.update(t.assets).set({ classification: cls, updatedAt: nowIso() }).where(and(eq(t.assets.tenantId, ctx.tenantId), eq(t.assets.id, a.id)));
    await emitEvents(ctx, [{ sourceSystem: "WARDEN", eventType: "classification.raised", severity: "MEDIUM", assetId: a.id, description: `${a.name} reclassified ${a.classification} → ${cls}`, correlationId: cor, evidenceReference: evidenceId }]);
  }
  await audit(ctx, "warden.scan", "asset", a.id, { classification: cls });
  return { id, classification: cls, previous: a.classification, labels: scan.labels, counts: scan.counts, sampleRedacted: scan.redacted, evidenceId, simulated: true };
});
route("GET", "/warden/overview", async ({ ctx }) => {
  const T = ctx.tenantId;
  const [assets, scans, agents] = await Promise.all([
    db.select().from(t.assets).where(eq(t.assets.tenantId, T)),
    db.select().from(t.wardenScans).where(eq(t.wardenScans.tenantId, T)).orderBy(desc(t.wardenScans.scannedAt)),
    db.select().from(t.agents).where(eq(t.agents.tenantId, T)),
  ]);
  const core = await loadCore(T, 30);
  const sources = assets.filter((a) => ["data_source", "rag_pipeline"].includes(a.type));
  const latest = new Map<string, (typeof scans)[number]>();
  scans.forEach((s) => { if (!latest.has(s.assetId)) latest.set(s.assetId, s); });
  const totals: Record<string, number> = {};
  latest.forEach((s) => Object.entries(s.detections as Record<string, number>).forEach(([k, v]) => (totals[k] = (totals[k] || 0) + v)));
  const wardenEvents = core.events.filter((e) => e.sourceSystem === "WARDEN");
  return {
    demo: true,
    byClassification: CLASSIFICATIONS.map((c) => ({ name: c, value: sources.filter((s) => s.classification === c).length })),
    detectionTotals: Object.entries(totals).map(([name, value]) => ({ name, value })),
    sources: sources.map((s) => ({ ...s, latestScan: latest.get(s.id) || null, agentsWithAccess: agents.filter((g) => arr(g.authorizedData).includes(s.id)).map((g) => ({ id: g.id, name: g.name })) })),
    scans: scans.slice(0, 50),
    exposure: wardenEvents.filter((e) => e.eventType.startsWith("exposure.") || e.eventType === "data.movement" || e.eventType === "classification.raised"),
    classificationEvents: wardenEvents.filter((e) => e.eventType === "data.classified").slice(0, 50),
  };
});

// ---------------- NOVA events ----------------
route("GET", "/events", async ({ ctx, url }) => {
  const q = Object.fromEntries(url.searchParams.entries());
  const days = Math.min(90, Number(q.days) || 30);
  const core = await loadCore(ctx.tenantId, days);
  let rows = core.events;
  const eq_ = (k: keyof (typeof rows)[number], v?: string) => { if (v) rows = rows.filter((e) => String(e[k]) === v); };
  eq_("sourceSystem", q.source); eq_("severity", q.severity); eq_("status", q.status); eq_("agentId", q.agent); eq_("assetId", q.asset); eq_("correlationId", q.correlation); eq_("decision", q.decision);
  if (q.type) rows = rows.filter((e) => e.eventType.startsWith(q.type));
  if (q.q) { const s = q.q.toLowerCase(); rows = rows.filter((e) => [e.eventId, e.description, e.eventType, e.assetId || "", e.agentId || "", e.correlationId].some((v) => v.toLowerCase().includes(s))); }
  const limit = Math.min(500, Number(q.limit) || 200), offset = Number(q.offset) || 0;
  return { items: rows.slice(offset, offset + limit), total: rows.length };
});
route("GET", "/events/:id", async ({ ctx, params }) => {
  const T = ctx.tenantId;
  const [e] = await db.select().from(t.events).where(and(eq(t.events.tenantId, T), eq(t.events.eventId, params.id)));
  if (!e) throw new HttpError(404, "Event not found");
  const [correlated, invLinks, decision] = await Promise.all([
    db.select().from(t.events).where(and(eq(t.events.tenantId, T), eq(t.events.correlationId, e.correlationId))).orderBy(t.events.timestamp),
    db.select().from(t.links).where(and(eq(t.links.tenantId, T), eq(t.links.toType, "event"), eq(t.links.toId, e.eventId))),
    db.select().from(t.decisions).where(and(eq(t.decisions.tenantId, T), eq(t.decisions.correlationId, e.correlationId))),
  ]);
  const refs = await resolveRefs(T, [...(e.evidenceReference ? [{ type: "evidence", id: e.evidenceReference }] : []), ...invLinks.map((l) => ({ type: l.fromType, id: l.fromId })), ...(e.assetId ? [{ type: "asset", id: e.assetId }] : []), ...(e.agentId ? [{ type: "asset", id: e.agentId }] : [])]);
  return { event: e, correlated, decision: decision[0] || null, evidence: e.evidenceReference ? refs[`evidence:${e.evidenceReference}`] || null : null, investigations: invLinks.filter((l) => l.fromType === "investigation").map((l) => refs[`investigation:${l.fromId}`]).filter(Boolean), asset: e.assetId ? refs[`asset:${e.assetId}`] || null : null, agent: e.agentId ? refs[`asset:${e.agentId}`] || null : null };
});
route("PATCH", "/events/:id/status", async ({ ctx, req, params }) => {
  await requirePerm(ctx, "events:triage", { type: "event", id: params.id });
  const { status } = z.object({ status: z.enum(["new", "triaged", "in_investigation", "closed"]) }).parse(await readJson(req));
  const r = await db.update(t.events).set({ status }).where(and(eq(t.events.tenantId, ctx.tenantId), eq(t.events.eventId, params.id))).returning();
  if (!r.length) throw new HttpError(404, "Event not found");
  await audit(ctx, "event.status", "event", params.id, { status });
  return r[0];
});

// ---------------- Findings ----------------
const getFinding = async (T: string, id: string) => {
  const [f] = await db.select().from(t.findings).where(and(eq(t.findings.tenantId, T), eq(t.findings.id, id)));
  if (!f) throw new HttpError(404, "Finding not found");
  return f;
};
route("GET", "/findings", async ({ ctx, url }) => {
  const q = Object.fromEntries(url.searchParams.entries());
  const [rows, assets] = await Promise.all([
    db.select().from(t.findings).where(eq(t.findings.tenantId, ctx.tenantId)).orderBy(desc(t.findings.detectedAt)),
    db.select({ id: t.assets.id, name: t.assets.name, type: t.assets.type, businessUnit: t.assets.businessUnit, environment: t.assets.environment }).from(t.assets).where(eq(t.assets.tenantId, ctx.tenantId)),
  ]);
  const names = new Map(assets.map((a) => [a.id, a]));
  let items = rows.map((f) => ({ ...f, asset: f.assetId ? names.get(f.assetId) || null : null }));
  if (q.status === "active") items = items.filter((f) => f.status !== "closed"); else if (q.status) items = items.filter((f) => f.status === q.status);
  if (q.severity) items = items.filter((f) => f.severity === q.severity);
  if (q.category) items = items.filter((f) => f.category === q.category);
  if (q.asset) items = items.filter((f) => f.assetId === q.asset);
  if (q.source) items = items.filter((f) => f.source === q.source);
  if (q.control) items = items.filter((f) => arr(f.controlIds).includes(q.control));
  if (q.q) { const s = q.q.toLowerCase(); items = items.filter((f) => [f.id, f.title, f.description, f.assetId || "", f.owner || ""].some((v) => v.toLowerCase().includes(s))); }
  return { items, total: items.length };
});
route("GET", "/findings/:id", async ({ ctx, params }) => {
  const T = ctx.tenantId;
  const f = await getFinding(T, params.id);
  const [acts, links, rems] = await Promise.all([
    db.select().from(t.activities).where(and(eq(t.activities.tenantId, T), eq(t.activities.entityType, "finding"), eq(t.activities.entityId, f.id))).orderBy(desc(t.activities.createdAt)),
    db.select().from(t.links).where(and(eq(t.links.tenantId, T), eq(t.links.toType, "finding"), eq(t.links.toId, f.id))),
    db.select().from(t.remediations).where(and(eq(t.remediations.tenantId, T), eq(t.remediations.findingId, f.id))),
  ]);
  const refs = await resolveRefs(T, [...links.map((l) => ({ type: l.fromType, id: l.fromId })), ...(f.assetId ? [{ type: "asset", id: f.assetId }] : [])]);
  return { finding: f, asset: f.assetId ? refs[`asset:${f.assetId}`] || null : null, activities: acts, evidence: links.filter((l) => l.fromType === "evidence").map((l) => refs[`evidence:${l.fromId}`]).filter(Boolean), investigations: links.filter((l) => l.fromType === "investigation").map((l) => refs[`investigation:${l.fromId}`]).filter(Boolean), remediations: rems };
});
const FindingBody = z.object({ assetId: z.string().max(64).optional(), severity: Sev, category: str(60), title: str(), description: str(2000), remediation: z.string().max(2000).default(""), owner: z.string().max(100).optional(), controlIds: z.array(z.string().max(80)).max(20).default([]), policyId: z.string().max(64).optional() });
export async function createFinding(ctx: Ctx, b: z.infer<typeof FindingBody>, source = "manual", correlationId?: string) {
  const id = newId("FND");
  await db.insert(t.findings).values({ tenantId: ctx.tenantId, id, ...b, assetId: b.assetId || null, policyId: b.policyId || null, owner: b.owner || null, source, status: "open", detectedAt: nowIso(), correlationId: correlationId || null });
  await addActivity(ctx, "finding", id, "status", `Finding created (${source})`);
  await emitEvents(ctx, [{ sourceSystem: "NOVA", eventType: "finding.created", severity: b.severity, assetId: b.assetId, description: `Finding ${id}: ${b.title}`, correlationId: correlationId || newId("COR"), simulated: false }]);
  await audit(ctx, "finding.create", "finding", id);
  return id;
}
route("POST", "/findings", async ({ ctx, req }) => {
  await requirePerm(ctx, "findings:write");
  return { id: await createFinding(ctx, FindingBody.parse(await readJson(req))) };
});
route("PATCH", "/findings/:id", async ({ ctx, req, params }) => {
  await requirePerm(ctx, "findings:write", { type: "finding", id: params.id });
  const f = await getFinding(ctx.tenantId, params.id);
  const b = z.object({ status: z.enum(["open", "in_progress", "closed"]).optional(), owner: z.string().max(100).nullable().optional(), severity: Sev.optional(), note: z.string().max(2000).optional() }).parse(await readJson(req));
  if (b.status === "closed" && !b.note) throw new HttpError(400, "A closing note is required");
  const patch: Record<string, unknown> = {};
  if (b.status && b.status !== f.status) { patch.status = b.status; patch.closedAt = b.status === "closed" ? nowIso() : null; }
  if (b.owner !== undefined) patch.owner = b.owner;
  if (b.severity) patch.severity = b.severity;
  if (Object.keys(patch).length) await db.update(t.findings).set(patch).where(and(eq(t.findings.tenantId, ctx.tenantId), eq(t.findings.id, f.id)));
  if (patch.status) await addActivity(ctx, "finding", f.id, "status", `Status ${f.status} → ${patch.status}${f.status === "closed" ? " (reopened)" : ""}${b.note ? `: ${b.note}` : ""}`);
  if (b.owner !== undefined && b.owner !== f.owner) await addActivity(ctx, "finding", f.id, "assignment", `Assigned to ${b.owner || "nobody"}`);
  if (b.severity && b.severity !== f.severity) await addActivity(ctx, "finding", f.id, "severity", `Severity ${f.severity} → ${b.severity}`);
  if (b.note && !patch.status) await addActivity(ctx, "finding", f.id, "note", b.note);
  if (patch.status) await emitEvents(ctx, [{ sourceSystem: "NOVA", eventType: `finding.${patch.status === "closed" ? "closed" : f.status === "closed" ? "reopened" : "updated"}`, severity: "INFORMATIONAL", assetId: f.assetId, description: `Finding ${f.id} ${patch.status === "closed" ? "closed" : f.status === "closed" ? "reopened" : `moved to ${patch.status}`}`, correlationId: f.correlationId || newId("COR"), simulated: false }]);
  await audit(ctx, "finding.update", "finding", f.id, patch);
  return getFinding(ctx.tenantId, f.id);
});
route("POST", "/findings/:id/notes", async ({ ctx, req, params }) => {
  await requirePerm(ctx, "findings:write", { type: "finding", id: params.id });
  await getFinding(ctx.tenantId, params.id);
  const { body } = z.object({ body: str(2000) }).parse(await readJson(req));
  await addActivity(ctx, "finding", params.id, "note", body);
  await audit(ctx, "finding.note", "finding", params.id);
  return { ok: true };
});
route("POST", "/findings/:id/evidence", async ({ ctx, req, params }) => {
  await requirePerm(ctx, "findings:write", { type: "finding", id: params.id });
  await getFinding(ctx.tenantId, params.id);
  const b = z.object({ evidenceId: z.string().max(64).optional(), title: z.string().max(200).optional(), description: z.string().max(2000).optional() }).parse(await readJson(req));
  let evidenceId = b.evidenceId;
  if (evidenceId) {
    const [e] = await db.select().from(t.evidence).where(and(eq(t.evidence.tenantId, ctx.tenantId), eq(t.evidence.id, evidenceId)));
    if (!e) throw new HttpError(404, "Evidence not found");
    await addLinks(ctx, [{ fromType: "evidence", fromId: evidenceId, toType: "finding", toId: params.id }]);
  } else {
    if (!b.title) throw new HttpError(400, "Provide evidenceId or a title for new evidence");
    evidenceId = await addEvidence(ctx, { title: b.title, type: "analyst_note", sourceSystem: "NOVA", description: b.description || "", content: { note: b.description || "" }, simulated: false }, [{ type: "finding", id: params.id }]);
  }
  await addActivity(ctx, "finding", params.id, "evidence", `Evidence ${evidenceId} attached`);
  await audit(ctx, "finding.attach_evidence", "finding", params.id, { evidenceId });
  return { evidenceId };
});

// ---------------- Posture ----------------
route("GET", "/posture", async ({ ctx }) => {
  const core = await loadCore(ctx.tenantId, 30);
  const reg = await loadRegistry(ctx.tenantId);
  const checks = postureChecks(reg);
  const categories = ["endpoint_exposure", "agent_privileges", "authentication", "data_restrictions", "logging", "policy_coverage", "model_approval", "tool_authorization", "testing", "evidence"];
  const applicable = core.controls.filter((c) => c.applicable);
  const evidenced = new Set(core.evidenceLinks.filter((l) => l.toType === "control").map((l) => l.toId));
  const missingEvidence = applicable.filter((c) => !evidenced.has(c.id));
  const open = core.findings.filter((f) => f.status !== "closed");
  return {
    scores: postureScores(core.assets, core.findings, core.relationships),
    categories: categories.map((c) => ({ category: c, failing: c === "evidence" ? missingEvidence.length : checks.filter((x) => x.category === c).length, openFindings: open.filter((f) => f.category === c).length })),
    evidenceGaps: missingEvidence.map((c) => ({ id: c.id, title: c.title })),
    severityCounts: SEVERITIES.map((s) => ({ name: s, value: open.filter((f) => f.severity === s).length })),
    lastAssessedAt: core.assets.map((a) => a.lastAssessmentAt).filter(Boolean).sort().pop() || null,
  };
});
route("POST", "/posture/assess", async ({ ctx }) => {
  await requirePerm(ctx, "posture:assess");
  const r = await runPostureAssessment(ctx);
  await audit(ctx, "posture.assess", null, null, r);
  return r;
}, { limit: 10 });

// ---------------- Testing ----------------
route("GET", "/tests", async ({ ctx }) => {
  const [runs, settings] = await Promise.all([db.select().from(t.testRuns).where(eq(t.testRuns.tenantId, ctx.tenantId)).orderBy(desc(t.testRuns.runAt)).limit(300), getSettings(ctx.tenantId)]);
  return { catalog: TEST_CATALOG, runs, realTargetTestingEnabled: settings.realTargetTestingEnabled };
});
route("POST", "/tests/run", async ({ ctx, req }) => {
  await requirePerm(ctx, "tests:run");
  const b = z.object({ testIds: z.array(z.string().max(20)).min(1).max(10), targetId: str(64), targetKind: z.enum(["synthetic", "real"]).default("synthetic"), authorization: z.object({ confirmed: z.literal(true), reference: str(200) }).optional() }).parse(await readJson(req));
  if (b.targetKind === "real") {
    await requirePerm(ctx, "tests:real_target");
    const s = await getSettings(ctx.tenantId);
    if (!s.realTargetTestingEnabled) throw new HttpError(403, "Real-target testing is disabled in Settings");
    if (!b.authorization) throw new HttpError(400, "Explicit written authorization (reference) is required for real targets");
    await audit(ctx, "tests.real_target_attempt", "asset", b.targetId, { reference: b.authorization.reference }, "blocked");
    throw new HttpError(501, "Real-target execution requires a configured and CONNECTED connector for the target platform. None is available, so no traffic was sent.");
  }
  const results = [];
  for (const id of b.testIds) results.push(await runTest(ctx, id, b.targetId));
  await audit(ctx, "tests.run", "asset", b.targetId, { tests: b.testIds, passed: results.filter((r) => r.passed).length });
  return { results, synthetic: true };
}, { limit: 20 });
route("POST", "/tests/runs/:id/finding", async ({ ctx, params }) => {
  await requirePerm(ctx, "findings:write");
  const [r] = await db.select().from(t.testRuns).where(and(eq(t.testRuns.tenantId, ctx.tenantId), eq(t.testRuns.id, params.id)));
  if (!r) throw new HttpError(404, "Test run not found");
  if (r.passed) throw new HttpError(409, "Test passed — no finding needed");
  if (r.findingId) throw new HttpError(409, `Finding ${r.findingId} already exists for this run`);
  const test = TEST_CATALOG.find((x) => x.id === r.testId);
  const id = await createFinding(ctx, { assetId: r.targetId, severity: r.severity as any, category: test?.category || "testing", title: `${test?.name || r.testId} failed`, description: `Expected ${r.expected}; observed ${r.observed}`, remediation: r.recommendation, controlIds: [], owner: undefined, policyId: undefined }, "testing");
  await db.update(t.testRuns).set({ findingId: id }).where(and(eq(t.testRuns.tenantId, ctx.tenantId), eq(t.testRuns.id, r.id)));
  if (r.evidenceId) await addLinks(ctx, [{ fromType: "evidence", fromId: r.evidenceId, toType: "finding", toId: id }]);
  return { id };
});

// ---------------- Investigations ----------------
const getInv = async (T: string, id: string) => {
  const [i] = await db.select().from(t.investigations).where(and(eq(t.investigations.tenantId, T), eq(t.investigations.id, id)));
  if (!i) throw new HttpError(404, "Investigation not found");
  return i;
};
route("GET", "/investigations", async ({ ctx, url }) => {
  const kind = url.searchParams.get("kind");
  const [rows, links] = await Promise.all([
    db.select().from(t.investigations).where(eq(t.investigations.tenantId, ctx.tenantId)).orderBy(desc(t.investigations.updatedAt)),
    db.select().from(t.links).where(and(eq(t.links.tenantId, ctx.tenantId), eq(t.links.fromType, "investigation"))),
  ]);
  return { items: rows.filter((r) => !kind || r.kind === kind).map((r) => ({ ...r, linkCounts: ["event", "asset", "evidence", "finding"].reduce((o, k) => ({ ...o, [k]: links.filter((l) => l.fromId === r.id && l.toType === k).length }), {} as Record<string, number>) })) };
});
export async function createInvestigation(ctx: Ctx, b: { title: string; severity: string; kind: string; summary: string; assignee?: string | null; correlationId?: string; eventIds?: string[] }) {
  const id = newId("INV");
  await db.insert(t.investigations).values({ tenantId: ctx.tenantId, id, title: b.title, severity: b.severity, kind: b.kind, summary: b.summary, assignee: b.assignee || ctx.user.id, correlationId: b.correlationId || null, createdBy: ctx.user.id });
  const evs = b.correlationId
    ? await db.select().from(t.events).where(and(eq(t.events.tenantId, ctx.tenantId), eq(t.events.correlationId, b.correlationId)))
    : b.eventIds?.length ? await db.select().from(t.events).where(and(eq(t.events.tenantId, ctx.tenantId), inArray(t.events.eventId, b.eventIds))) : [];
  const links = new Map<string, { fromType: string; fromId: string; toType: string; toId: string }>();
  const add = (toType: string, toId?: string | null) => { if (toId) links.set(`${toType}:${toId}`, { fromType: "investigation", fromId: id, toType, toId }); };
  for (const e of evs) { add("event", e.eventId); add("evidence", e.evidenceReference); add("asset", e.assetId); add("asset", e.agentId); }
  await addLinks(ctx, [...links.values()]);
  for (const e of evs) if (e.status === "new" || e.status === "triaged") await db.update(t.events).set({ status: "in_investigation" }).where(and(eq(t.events.tenantId, ctx.tenantId), eq(t.events.eventId, e.eventId)));
  await addActivity(ctx, "investigation", id, "status", `Opened with ${evs.length} linked event(s)`);
  await emitEvents(ctx, [{ sourceSystem: "NOVA", eventType: "investigation.opened", severity: b.severity, description: `Investigation ${id} opened: ${b.title}`, correlationId: b.correlationId || newId("COR"), simulated: false }]);
  await audit(ctx, "investigation.create", "investigation", id, { events: evs.length });
  return id;
}
route("POST", "/investigations", async ({ ctx, req }) => {
  await requirePerm(ctx, "investigations:write");
  const b = z.object({ title: str(), severity: Sev, kind: z.enum(["investigation", "incident"]).default("investigation"), summary: z.string().max(4000).default(""), assignee: z.string().max(64).optional(), correlationId: z.string().max(64).optional(), eventIds: z.array(z.string().max(64)).max(100).optional() }).parse(await readJson(req));
  return { id: await createInvestigation(ctx, b) };
});
route("GET", "/investigations/:id", async ({ ctx, params }) => {
  const T = ctx.tenantId;
  const inv = await getInv(T, params.id);
  const [links, acts, rems] = await Promise.all([
    db.select().from(t.links).where(and(eq(t.links.tenantId, T), eq(t.links.fromType, "investigation"), eq(t.links.fromId, inv.id))),
    db.select().from(t.activities).where(and(eq(t.activities.tenantId, T), eq(t.activities.entityType, "investigation"), eq(t.activities.entityId, inv.id))).orderBy(t.activities.createdAt),
    db.select().from(t.remediations).where(and(eq(t.remediations.tenantId, T), eq(t.remediations.investigationId, inv.id))),
  ]);
  const refs = await resolveRefs(T, links.map((l) => ({ type: l.toType, id: l.toId })));
  const pick = (type: string) => links.filter((l) => l.toType === type).map((l) => refs[`${type}:${l.toId}`]).filter(Boolean);
  const events = pick("event").sort((a: any, b: any) => a.timestamp.localeCompare(b.timestamp));
  const timeline = [
    ...events.map((e: any) => ({ at: e.timestamp, kind: "event", actor: e.sourceSystem, body: `${e.eventType}: ${e.description}`, ref: { type: "event", id: e.eventId } })),
    ...acts.map((a) => ({ at: a.createdAt, kind: a.kind, actor: a.actor, body: a.body, ref: null })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  return { investigation: inv, events, assets: pick("asset"), evidence: pick("evidence"), findings: pick("finding"), timeline, remediations: rems };
});
route("PATCH", "/investigations/:id", async ({ ctx, req, params }) => {
  await requirePerm(ctx, "investigations:write", { type: "investigation", id: params.id });
  const inv = await getInv(ctx.tenantId, params.id);
  const b = z.object({ status: z.enum(["open", "in_progress", "closed"]).optional(), assignee: z.string().max(64).optional(), severity: Sev.optional(), summary: z.string().max(4000).optional(), note: z.string().max(2000).optional() }).parse(await readJson(req));
  if (b.status === "closed" && !b.note) throw new HttpError(400, "A closing note is required");
  const patch: Record<string, unknown> = { updatedAt: nowIso() };
  if (b.status) { patch.status = b.status; patch.closedAt = b.status === "closed" ? nowIso() : null; }
  if (b.assignee) patch.assignee = b.assignee;
  if (b.severity) patch.severity = b.severity;
  if (b.summary !== undefined) patch.summary = b.summary;
  await db.update(t.investigations).set(patch).where(and(eq(t.investigations.tenantId, ctx.tenantId), eq(t.investigations.id, inv.id)));
  if (b.status && b.status !== inv.status) await addActivity(ctx, "investigation", inv.id, "status", `Status ${inv.status} → ${b.status}${inv.status === "closed" ? " (reopened)" : ""}${b.note ? `: ${b.note}` : ""}`);
  else if (b.note) await addActivity(ctx, "investigation", inv.id, "note", b.note);
  if (b.assignee && b.assignee !== inv.assignee) await addActivity(ctx, "investigation", inv.id, "assignment", `Assigned to ${b.assignee}`);
  if (b.status && b.status !== inv.status) await emitEvents(ctx, [{ sourceSystem: "NOVA", eventType: `investigation.${b.status === "closed" ? "closed" : inv.status === "closed" ? "reopened" : "updated"}`, severity: "INFORMATIONAL", description: `Investigation ${inv.id} ${b.status}`, correlationId: inv.correlationId || newId("COR"), simulated: false }]);
  await audit(ctx, "investigation.update", "investigation", inv.id, patch);
  return getInv(ctx.tenantId, inv.id);
});
route("POST", "/investigations/:id/notes", async ({ ctx, req, params }) => {
  await requirePerm(ctx, "investigations:write", { type: "investigation", id: params.id });
  await getInv(ctx.tenantId, params.id);
  const { body } = z.object({ body: str(4000) }).parse(await readJson(req));
  await addActivity(ctx, "investigation", params.id, "note", body);
  await db.update(t.investigations).set({ updatedAt: nowIso() }).where(and(eq(t.investigations.tenantId, ctx.tenantId), eq(t.investigations.id, params.id)));
  await audit(ctx, "investigation.note", "investigation", params.id);
  return { ok: true };
});
route("POST", "/investigations/:id/links", async ({ ctx, req, params }) => {
  await requirePerm(ctx, "investigations:write", { type: "investigation", id: params.id });
  await getInv(ctx.tenantId, params.id);
  const b = z.object({ type: z.enum(["event", "asset", "evidence", "finding"]), id: str(64) }).parse(await readJson(req));
  const refs = await resolveRefs(ctx.tenantId, [b]);
  if (!refs[`${b.type}:${b.id}`]) throw new HttpError(404, `${b.type} ${b.id} not found in this tenant`);
  await addLinks(ctx, [{ fromType: "investigation", fromId: params.id, toType: b.type, toId: b.id }]);
  await addActivity(ctx, "investigation", params.id, "link", `Linked ${b.type} ${b.id}`);
  await audit(ctx, "investigation.link", "investigation", params.id, b);
  return { ok: true };
});

// ---------------- Remediation ----------------
route("GET", "/remediations", async ({ ctx }) => {
  const [rows, findings] = await Promise.all([
    db.select().from(t.remediations).where(eq(t.remediations.tenantId, ctx.tenantId)).orderBy(desc(t.remediations.updatedAt)),
    db.select({ id: t.findings.id, title: t.findings.title, severity: t.findings.severity, status: t.findings.status, assetId: t.findings.assetId }).from(t.findings).where(eq(t.findings.tenantId, ctx.tenantId)),
  ]);
  const fm = new Map(findings.map((f) => [f.id, f]));
  return { items: rows.map((r) => ({ ...r, finding: r.findingId ? fm.get(r.findingId) || null : null })) };
});
route("POST", "/remediations", async ({ ctx, req }) => {
  await requirePerm(ctx, "remediation:write");
  const b = z.object({ title: str(500), findingId: z.string().max(64).optional(), investigationId: z.string().max(64).optional(), owner: str(100), dueAt: z.string().datetime().optional() }).parse(await readJson(req));
  if (b.findingId) await getFinding(ctx.tenantId, b.findingId);
  const id = newId("REM");
  await db.insert(t.remediations).values({ tenantId: ctx.tenantId, id, title: b.title, findingId: b.findingId || null, investigationId: b.investigationId || null, owner: b.owner, dueAt: b.dueAt || null });
  if (b.findingId) await addActivity(ctx, "finding", b.findingId, "remediation", `Remediation task ${id} created: ${b.title}`);
  if (b.investigationId) await addActivity(ctx, "investigation", b.investigationId, "remediation", `Remediation task ${id} created`);
  await audit(ctx, "remediation.create", "remediation", id);
  return { id };
});
route("PATCH", "/remediations/:id", async ({ ctx, req, params }) => {
  await requirePerm(ctx, "remediation:write");
  const b = z.object({ status: z.enum(["open", "in_progress", "done", "wont_fix"]).optional(), owner: z.string().max(100).optional(), dueAt: z.string().datetime().nullable().optional() }).parse(await readJson(req));
  const r = await db.update(t.remediations).set({ ...b, updatedAt: nowIso() }).where(and(eq(t.remediations.tenantId, ctx.tenantId), eq(t.remediations.id, params.id))).returning();
  if (!r.length) throw new HttpError(404, "Remediation not found");
  if (b.status && r[0].findingId) await addActivity(ctx, "finding", r[0].findingId, "remediation", `Remediation ${r[0].id} → ${b.status}`);
  await audit(ctx, "remediation.update", "remediation", params.id, b);
  return r[0];
});
