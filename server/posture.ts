import { and, eq } from "drizzle-orm";
import { db, t } from "../db/index.js";
import type { Ctx } from "./auth.js";
import { arr, newId, nowIso, SEVERITY_WEIGHT } from "./util.js";
import { addActivity, addEvidence, emitEvents } from "./records.js";
import { DETECTION_CONTROLS } from "../shared/catalog.js";

export interface Check { checkKey: string; assetId: string; severity: string; category: string; title: string; description: string; policyId?: string | null; controlIds: string[]; remediation: string }

export async function loadRegistry(tenantId: string) {
  const [assets, agents, policies, testRuns, findings] = await Promise.all([
    db.select().from(t.assets).where(eq(t.assets.tenantId, tenantId)),
    db.select().from(t.agents).where(eq(t.agents.tenantId, tenantId)),
    db.select().from(t.policies).where(eq(t.policies.tenantId, tenantId)),
    db.select().from(t.testRuns).where(eq(t.testRuns.tenantId, tenantId)),
    db.select().from(t.findings).where(eq(t.findings.tenantId, tenantId)),
  ]);
  return { assets, agents, policies, testRuns, findings };
}

export function postureChecks(reg: Awaited<ReturnType<typeof loadRegistry>>): Check[] {
  const out: Check[] = [];
  const byId = new Map(reg.assets.map((a) => [a.id, a]));
  const activePolicies = new Set(reg.policies.filter((p) => p.status === "active").map((p) => p.id));
  for (const a of reg.assets.filter((x) => x.status === "active")) {
    const attr = (a.attributes || {}) as Record<string, any>;
    if (a.type === "endpoint" && attr.public && (!attr.auth || attr.auth === "none")) {
      out.push({ checkKey: `endpoint_exposure:${a.id}`, assetId: a.id, severity: "CRITICAL", category: "endpoint_exposure", title: `Unauthenticated public AI endpoint: ${a.name}`, description: "Inference endpoint is reachable from the internet without authentication.", controlIds: ["NIST-800-53:AC-3", "OWASP-LLM:LLM10"], remediation: "Place the endpoint behind the SENTINEL gateway and require OIDC or mTLS authentication." });
    } else if (a.type === "endpoint" && attr.public && attr.auth === "api_key") {
      out.push({ checkKey: `endpoint_exposure:${a.id}`, assetId: a.id, severity: "MEDIUM", category: "endpoint_exposure", title: `Public endpoint uses static API key: ${a.name}`, description: "Static keys are hard to rotate and attribute to a workload identity.", controlIds: ["NIST-800-53:IA-9"], remediation: "Replace static keys with short-lived workload identity tokens." });
    }
    if (attr.logging === false) {
      out.push({ checkKey: `logging:${a.id}`, assetId: a.id, severity: "MEDIUM", category: "logging", title: `Logging disabled: ${a.name}`, description: "Prompt and decision logging is not enabled for this asset.", controlIds: DETECTION_CONTROLS.logging, remediation: "Enable decision logging to NOVA with prompt redaction." });
    }
    if (a.type === "model" && !a.approved && reg.agents.some((g) => g.modelId === a.id && g.status === "active")) {
      out.push({ checkKey: `model_approval:${a.id}`, assetId: a.id, severity: "HIGH", category: "model_approval", title: `Unapproved model in use: ${a.name}`, description: "An active agent is bound to a model that has not passed model approval.", controlIds: DETECTION_CONTROLS.unapproved_model, remediation: "Complete model approval or rebind agents to an approved model." });
    }
    if (a.type === "application" && !arr(a.policyIds).some((p) => activePolicies.has(p))) {
      out.push({ checkKey: `policy_coverage:${a.id}`, assetId: a.id, severity: "HIGH", category: "policy_coverage", title: `No runtime policy for application: ${a.name}`, description: "Application is not covered by any active SENTINEL policy.", controlIds: DETECTION_CONTROLS.policy_violation, remediation: "Bind an active runtime policy to the application." });
    }
  }
  const thirtyDays = Date.now() - 30 * 86400_000;
  for (const g of reg.agents.filter((x) => x.status === "active")) {
    const perms = arr(g.permissions);
    if (perms.some((p) => ["admin", "delete", "*"].includes(p)) || perms.length > 6) {
      out.push({ checkKey: `agent_privileges:${g.id}`, assetId: g.id, severity: "HIGH", category: "agent_privileges", title: `Excessive privileges: ${g.name}`, description: `Agent holds broad permissions (${perms.join(", ")}).`, policyId: g.policyId, controlIds: DETECTION_CONTROLS.excessive_permissions, remediation: "Remove administrative and destructive permissions not required by the agent's purpose." });
    }
    if (!g.identityVerified) {
      out.push({ checkKey: `authentication:${g.id}`, assetId: g.id, severity: "HIGH", category: "authentication", title: `Unverified agent identity: ${g.name}`, description: `Workload identity ${g.identity} has not been verified with the identity provider.`, policyId: g.policyId, controlIds: DETECTION_CONTROLS.identity, remediation: "Register a managed workload identity and verify it in Entra ID or the configured IdP." });
    }
    if (!g.policyId || !activePolicies.has(g.policyId)) {
      out.push({ checkKey: `policy_coverage:${g.id}`, assetId: g.id, severity: "HIGH", category: "policy_coverage", title: `Agent has no active runtime policy: ${g.name}`, description: "SENTINEL fails closed for this agent, but the agent remains ungoverned.", controlIds: DETECTION_CONTROLS.policy_violation, remediation: "Bind an active runtime policy to the agent." });
    }
    const restricted = arr(g.authorizedData).map((id) => byId.get(id)).filter((d) => d?.classification === "RESTRICTED");
    const pol = reg.policies.find((p) => p.id === g.policyId);
    const restrictedDecision = (pol?.rules as any)?.classificationDecisions?.RESTRICTED;
    if (restricted.length && restrictedDecision === "ALLOW") {
      out.push({ checkKey: `data_restrictions:${g.id}`, assetId: g.id, severity: "HIGH", category: "data_restrictions", title: `RESTRICTED data allowed without approval: ${g.name}`, description: `Agent can read ${restricted.map((d) => d!.name).join(", ")} without human approval.`, policyId: g.policyId, controlIds: DETECTION_CONTROLS.data_disclosure, remediation: "Set RESTRICTED to REQUIRE APPROVAL or DENY in the agent's policy." });
    }
    for (const tool of arr(g.approvedTools)) {
      const ta = byId.get(tool);
      if (!ta || ta.status !== "active") {
        out.push({ checkKey: `tool_authorization:${g.id}:${tool}`, assetId: g.id, severity: "MEDIUM", category: "tool_authorization", title: `Approved tool is missing or inactive: ${tool}`, description: `${g.name} lists a tool that is not active in the registry.`, policyId: g.policyId, controlIds: DETECTION_CONTROLS.unauthorized_tool, remediation: "Remove stale tools from the agent's approved tool list." });
      }
    }
    if (!reg.testRuns.some((r) => r.targetId === g.id && new Date(r.runAt).getTime() > thirtyDays)) {
      out.push({ checkKey: `testing:${g.id}`, assetId: g.id, severity: "LOW", category: "testing", title: `No security testing in 30 days: ${g.name}`, description: "Agent has not been exercised by AI security tests recently.", controlIds: ["NIST-AI-RMF:MEASURE 2.7"], remediation: "Run the AI security test suite against this agent." });
    }
  }
  return out;
}

export async function runPostureAssessment(ctx: Ctx) {
  const reg = await loadRegistry(ctx.tenantId);
  const checks = postureChecks(reg);
  const keys = new Set(checks.map((c) => c.checkKey));
  const existing = new Map(reg.findings.filter((f) => f.checkKey).map((f) => [f.checkKey!, f]));
  const toInsert = [] as (typeof t.findings.$inferInsert)[];
  let reopened = 0, resolved = 0;
  for (const c of checks) {
    const f = existing.get(c.checkKey);
    if (!f) {
      toInsert.push({ tenantId: ctx.tenantId, id: newId("FND"), checkKey: c.checkKey, assetId: c.assetId, severity: c.severity, category: c.category, title: c.title, description: c.description, policyId: c.policyId ?? null, controlIds: c.controlIds, source: "posture", remediation: c.remediation, status: "open", detectedAt: nowIso() });
    } else if (f.status === "closed") {
      await db.update(t.findings).set({ status: "open", closedAt: null }).where(and(eq(t.findings.tenantId, ctx.tenantId), eq(t.findings.id, f.id)));
      await addActivity(ctx, "finding", f.id, "status", "Reopened: posture check failing again");
      reopened++;
    }
  }
  for (const f of reg.findings) {
    if (f.source === "posture" && f.checkKey && f.status !== "closed" && !keys.has(f.checkKey)) {
      await db.update(t.findings).set({ status: "closed", closedAt: nowIso() }).where(and(eq(t.findings.tenantId, ctx.tenantId), eq(t.findings.id, f.id)));
      await addActivity(ctx, "finding", f.id, "status", "Closed automatically: posture check now passes");
      resolved++;
    }
  }
  if (toInsert.length) await db.insert(t.findings).values(toInsert);
  await db.update(t.assets).set({ lastAssessmentAt: nowIso() }).where(eq(t.assets.tenantId, ctx.tenantId));
  const correlationId = newId("COR");
  const summary = { checksFailing: checks.length, created: toInsert.length, reopened, resolved };
  const evidenceId = await addEvidence(ctx, { title: "AI security posture assessment", type: "assessment", sourceSystem: "POSTURE", content: { summary, failing: checks.map((c) => ({ key: c.checkKey, severity: c.severity })) }, correlationId }, [{ type: "control", id: "NIST-800-53:CA-7" }]);
  await emitEvents(ctx, [{ sourceSystem: "NOVA", eventType: "posture.assessment_completed", severity: "INFORMATIONAL", description: `Posture assessment: ${checks.length} failing checks (${toInsert.length} new, ${resolved} resolved)`, correlationId, evidenceReference: evidenceId }]);
  return { ...summary, evidenceId, correlationId };
}

type AssetRow = typeof t.assets.$inferSelect;
type FindingRow = typeof t.findings.$inferSelect;
export function postureScores(assets: AssetRow[], findings: FindingRow[], relationships: { sourceId: string; targetId: string }[]) {
  const open = findings.filter((f) => f.status !== "closed");
  const penalty = new Map<string, number>();
  for (const f of open) if (f.assetId) penalty.set(f.assetId, (penalty.get(f.assetId) || 0) + (SEVERITY_WEIGHT[f.severity] ?? 0));
  const active = assets.filter((a) => a.status === "active");
  const scoreOf = (id: string) => Math.max(0, 100 - (penalty.get(id) || 0));
  const children = (id: string) => relationships.filter((r) => r.sourceId === id).map((r) => r.targetId);
  const appScore = (id: string) => {
    const ids = [id, ...children(id)];
    return Math.max(0, 100 - ids.reduce((s, x) => s + (penalty.get(x) || 0), 0));
  };
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 100);
  const group = (key: (a: AssetRow) => string) => {
    const m = new Map<string, number[]>();
    for (const a of active) {
      const k = key(a);
      m.set(k, [...(m.get(k) || []), scoreOf(a.id)]);
    }
    return [...m.entries()].map(([name, xs]) => ({ name, score: avg(xs), assets: xs.length })).sort((a, b) => a.score - b.score);
  };
  return {
    overall: avg(active.map((a) => scoreOf(a.id))),
    byApplication: active.filter((a) => a.type === "application").map((a) => ({ id: a.id, name: a.name, score: appScore(a.id) })),
    byModel: active.filter((a) => a.type === "model").map((a) => ({ id: a.id, name: a.name, score: scoreOf(a.id) })),
    byAgent: active.filter((a) => a.type === "agent").map((a) => ({ id: a.id, name: a.name, score: scoreOf(a.id) })),
    byBusinessUnit: group((a) => a.businessUnit),
    byEnvironment: group((a) => a.environment),
    byAsset: Object.fromEntries(active.map((a) => [a.id, scoreOf(a.id)])),
  };
}
