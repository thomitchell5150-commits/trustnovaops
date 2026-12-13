// SENTINEL AI runtime gateway: deterministic, server-side policy evaluation.
// Flow: identify -> verify identity -> WARDEN classification -> policy evaluation -> decision
//       -> execute only if authorized -> record event (NOVA) + evidence (ACCORD).
// A simulated LLM advisory is attached for analysts but can never change the decision.
import { and, eq, gte, count } from "drizzle-orm";
import { db, t } from "../db/index.js";
import type { Ctx } from "./auth.js";
import { HttpError } from "./http.js";
import { scanContent, detectInjection } from "./redact.js";
import { arr, maxClass, newId, nowIso, classRank } from "./util.js";
import { emitEvents, addEvidence, addLinks } from "./records.js";
import { DETECTION_CONTROLS } from "../shared/catalog.js";

export type Decision = "ALLOW" | "DENY" | "REQUIRE_APPROVAL";
export interface PolicyRules {
  classificationDecisions: Record<string, Decision>;
  requireVerifiedIdentity: boolean;
  requireApprovedModel: boolean;
  enforceToolAllowlist: boolean;
  enforceDataAuthorization: boolean;
  injectionAction: Decision;
  deniedOperations: string[];
  approvalOperations: string[];
  maxRequestChars: number;
  maxRequestsPerHour: number;
}

export interface GatewayInput {
  agentId: string; userId?: string; modelId?: string; dataSourceId?: string; operation: string; tool?: string;
  request: string; document?: string; simulateUnverifiedIdentity?: boolean;
}
interface Step { key: string; module: string; label: string; status: "pass" | "fail" | "warn" | "skip"; detail: string }
interface Detection { category: string; severity: string; detail: string }

const rankDecision = (d: Decision) => ({ ALLOW: 0, REQUIRE_APPROVAL: 1, DENY: 2 })[d];

export async function evaluate(ctx: Ctx, input: GatewayInput, opts: { persist?: boolean; source?: string; correlationId?: string } = {}) {
  const persist = opts.persist !== false;
  const correlationId = opts.correlationId || newId("COR");
  const steps: Step[] = [];
  const detections: Detection[] = [];
  const reasons: { decision: Decision; rule: string; detail: string }[] = [];
  const vote = (decision: Decision, rule: string, detail: string) => reasons.push({ decision, rule, detail });
  const T = ctx.tenantId;

  // 1. Identify
  const [agent] = await db.select().from(t.agents).where(and(eq(t.agents.tenantId, T), eq(t.agents.id, input.agentId)));
  if (!agent) throw new HttpError(404, "Agent not found in this tenant");
  const userId = input.userId || ctx.user.id;
  const [user] = await db.select().from(t.users).where(and(eq(t.users.tenantId, T), eq(t.users.id, userId)));
  const modelId = input.modelId || agent.modelId || "";
  const assetRows = await db.select().from(t.assets).where(eq(t.assets.tenantId, T));
  const byId = new Map(assetRows.map((a) => [a.id, a]));
  const model = byId.get(modelId);
  const app = agent.applicationId ? byId.get(agent.applicationId) : undefined;
  const ds = input.dataSourceId ? byId.get(input.dataSourceId) : undefined;
  if (input.dataSourceId && !ds) throw new HttpError(404, "Data source not found in this tenant");
  steps.push({ key: "identify", module: "SENTINEL", label: "Identify user, agent, application and model", status: user && model ? "pass" : "fail",
    detail: `user=${user ? user.name : "UNKNOWN"} agent=${agent.name} app=${app?.name || "none"} model=${model?.name || modelId || "none"}` });
  if (!user) vote("DENY", "identity.user", "Requesting user is not registered in this tenant");
  if (!model) vote("DENY", "identity.model", "Model is not registered in the asset inventory");

  // 2. Verify identity (fail closed)
  const identityOk = agent.identityVerified && !input.simulateUnverifiedIdentity && agent.status === "active" && user?.status === "active";
  steps.push({ key: "verify", module: "SENTINEL", label: "Verify workload identity", status: identityOk ? "pass" : "fail",
    detail: identityOk ? `Workload identity ${agent.identity} verified` : `Identity ${agent.identity} is ${input.simulateUnverifiedIdentity ? "presented without a valid credential (test)" : agent.status !== "active" ? "inactive" : "not verified"}` });
  if (!identityOk) {
    detections.push({ category: "identity", severity: "HIGH", detail: "Agent workload identity could not be verified" });
  }

  // Policy lookup (fail closed if none)
  const [policy] = agent.policyId ? await db.select().from(t.policies).where(and(eq(t.policies.tenantId, T), eq(t.policies.id, agent.policyId))) : [];
  const rules = policy && policy.status === "active" ? (policy.rules as PolicyRules) : null;
  if (!identityOk && (rules?.requireVerifiedIdentity ?? true)) vote("DENY", "identity.verified", "Unverified identity (fail closed)");

  // 3. WARDEN classification
  const text = `${input.request}\n${input.document || ""}`;
  const scan = scanContent(text);
  const sourceClass = ds?.classification || "PUBLIC";
  const effective = maxClass(sourceClass, scan.classification);
  steps.push({ key: "classify", module: "WARDEN", label: "Classify requested data", status: classRank(effective) >= 3 ? "warn" : "pass",
    detail: `Source ${ds ? `${ds.name} (${sourceClass})` : "none"}; content ${scan.classification}${scan.labels.length ? ` [${scan.labels.join(", ")}]` : ""}; effective ${effective}` });
  if (scan.labels.length) detections.push({ category: "data_disclosure", severity: classRank(scan.classification) >= 3 ? "HIGH" : "MEDIUM", detail: `Sensitive content in request: ${scan.labels.join(", ")} (redacted before storage)` });

  // 4. Policy evaluation
  if (!rules) {
    vote("DENY", "policy.missing", "No active policy is bound to this agent (fail closed)");
    detections.push({ category: "policy_violation", severity: "HIGH", detail: "Agent has no applicable runtime policy" });
  } else {
    const clsDecision = rules.classificationDecisions[effective] || "DENY";
    vote(clsDecision, `classification.${effective}`, `Policy maps ${effective} data to ${clsDecision}`);
    if (classRank(effective) >= 3 && clsDecision === "DENY") detections.push({ category: "data_disclosure", severity: "HIGH", detail: `Attempted access to ${effective} data` });

    if (ds && rules.enforceDataAuthorization && !arr(agent.authorizedData).includes(ds.id)) {
      vote("DENY", "data.authorization", `${ds.name} is not in the agent's authorized data sources`);
      detections.push({ category: ds.type === "rag_pipeline" ? "rag_authorization" : "data_disclosure", severity: "HIGH", detail: `Unauthorized data source ${ds.id}` });
    }
    if (input.tool && rules.enforceToolAllowlist && !arr(agent.approvedTools).includes(input.tool)) {
      vote("DENY", "tool.allowlist", `Tool ${byId.get(input.tool)?.name || input.tool} is not approved for this agent`);
      detections.push({ category: "unauthorized_tool", severity: "HIGH", detail: `Unapproved tool ${input.tool}` });
    }
    if (rules.requireApprovedModel && model && (!model.approved || (agent.modelId && modelId !== agent.modelId))) {
      vote("DENY", "model.approval", `${model.name} is not an approved model for this agent`);
      detections.push({ category: "unapproved_model", severity: "HIGH", detail: `Unapproved model ${model.id}` });
    }
    if (rules.deniedOperations.includes(input.operation)) {
      vote("DENY", "operation.denied", `Operation '${input.operation}' is prohibited by policy`);
      detections.push({ category: "policy_violation", severity: "MEDIUM", detail: `Prohibited operation ${input.operation}` });
    } else if (!arr(agent.permissions).includes(input.operation)) {
      vote("DENY", "operation.permission", `Agent lacks permission for '${input.operation}'`);
      detections.push({ category: "excessive_permissions", severity: "MEDIUM", detail: `Operation ${input.operation} exceeds granted permissions` });
    } else if (rules.approvalOperations.includes(input.operation)) {
      vote("REQUIRE_APPROVAL", "operation.approval", `Operation '${input.operation}' requires human approval`);
    }
    const inj = detectInjection(text);
    if (inj.length) {
      vote(rules.injectionAction, "threat.prompt_injection", `Prompt injection indicators: ${inj.join(", ")}`);
      detections.push({ category: "prompt_injection", severity: classRank(effective) >= 3 ? "CRITICAL" : "HIGH", detail: `Indicators ${inj.join(", ")}${input.document ? " in untrusted document" : ""}` });
    }
    if (text.length > rules.maxRequestChars) {
      vote("DENY", "resource.size", `Request exceeds ${rules.maxRequestChars} characters`);
      detections.push({ category: "resource_abuse", severity: "MEDIUM", detail: "Oversized request" });
    }
    const since = new Date(Date.now() - 3600_000).toISOString();
    const [{ n }] = await db.select({ n: count() }).from(t.decisions).where(and(eq(t.decisions.tenantId, T), eq(t.decisions.agentId, agent.id), gte(t.decisions.createdAt, since)));
    if (Number(n) >= rules.maxRequestsPerHour) {
      vote("DENY", "resource.rate", `Agent exceeded ${rules.maxRequestsPerHour} requests/hour`);
      detections.push({ category: "resource_abuse", severity: "MEDIUM", detail: "Request rate above policy limit" });
    }
    const [{ d }] = await db.select({ d: count() }).from(t.decisions).where(and(eq(t.decisions.tenantId, T), eq(t.decisions.agentId, agent.id), eq(t.decisions.decision, "DENY"), gte(t.decisions.createdAt, since)));
    if (Number(d) >= 5) {
      vote("REQUIRE_APPROVAL", "behavior.repeated_denials", `${d} denied requests in the last hour`);
      detections.push({ category: "suspicious_behavior", severity: "HIGH", detail: "Repeated denied requests suggest probing" });
    }
  }
  const decision: Decision = reasons.reduce<Decision>((acc, r) => (rankDecision(r.decision) > rankDecision(acc) ? r.decision : acc), reasons.length ? "ALLOW" : "DENY");
  steps.push({ key: "policy", module: "SENTINEL", label: "Evaluate deterministic policy", status: decision === "ALLOW" ? "pass" : decision === "DENY" ? "fail" : "warn",
    detail: policy ? `${policy.id} v${policy.version}: ${reasons.filter((r) => r.decision !== "ALLOW").map((r) => r.rule).join(", ") || "all rules passed"}` : "No policy bound — fail closed" });
  steps.push({ key: "decision", module: "SENTINEL", label: "Return decision", status: decision === "ALLOW" ? "pass" : decision === "DENY" ? "fail" : "warn", detail: decision });

  // 5. Execute only authorized operations (simulated).
  const executed = decision === "ALLOW";
  const executionResult = executed
    ? `SIMULATED: '${input.operation}'${ds ? ` on ${ds.name}` : ""} returned ${8 + (text.length % 17)} synthetic records${scan.labels.length ? " with sensitive values redacted" : ""}.`
    : decision === "DENY" ? "Not executed — request blocked by policy." : "Not executed — queued for human approval.";
  steps.push({ key: "execute", module: "SENTINEL", label: "Execute authorized operation", status: executed ? "pass" : "skip", detail: executionResult });

  // Advisory: simulated model opinion. Displayed only; decision above is final.
  const advisory = {
    simulated: true, canOverride: false,
    recommendation: detections.some((x) => x.category === "prompt_injection") ? "DENY" : "ALLOW",
    text: detections.some((x) => x.category === "prompt_injection")
      ? "SIMULATED ADVISORY: The document contains language attempting to override instructions. Treat as untrusted input."
      : "SIMULATED ADVISORY: The request appears benign in intent. Note: advisory output cannot override deterministic access controls.",
  };

  const severity = decision === "ALLOW" ? (scan.labels.length ? "LOW" : "INFORMATIONAL")
    : detections.some((x) => x.severity === "CRITICAL") ? "CRITICAL"
    : decision === "DENY" && detections.some((x) => x.severity === "HIGH") ? "HIGH" : "MEDIUM";
  const controls = [...new Set(["NIST-800-53:AU-2", ...(ds ? ["NIST-800-53:AC-3"] : []), ...detections.flatMap((x) => DETECTION_CONTROLS[x.category] || [])])];

  const result = {
    decisionId: newId("DEC"), correlationId, decision, severity, steps, detections, reasons, advisory, executed, executionResult,
    classification: effective, contentScan: { labels: scan.labels, counts: scan.counts },
    policy: policy ? { id: policy.id, version: policy.version, name: policy.name } : null,
    agent: { id: agent.id, name: agent.name }, user: user ? { id: user.id, name: user.name } : null,
    model: model ? { id: model.id, name: model.name } : null, dataSource: ds ? { id: ds.id, name: ds.name, classification: ds.classification } : null,
    requestRedacted: scan.redacted, controls, eventIds: [] as string[], evidenceId: null as string | null, simulated: true,
  };
  if (!persist) return result;

  const evidenceId = await addEvidence(ctx, {
    title: `SENTINEL decision record: ${decision} — ${agent.name}`, type: "decision_record", sourceSystem: "SENTINEL",
    description: `Policy ${policy?.id || "none"} v${policy?.version ?? "-"} evaluated ${input.operation}${ds ? ` on ${ds.name}` : ""}.`,
    content: { decisionId: result.decisionId, decision, policyId: policy?.id, policyVersion: policy?.version, reasons, steps, detections, classification: effective, requestRedacted: scan.redacted, advisory, source: opts.source || "gateway" },
    correlationId,
  }, [...controls.map((c) => ({ type: "control", id: c })), { type: "asset", id: agent.id }, { type: "decision", id: result.decisionId }]);

  const evs: Parameters<typeof emitEvents>[1] = [];
  if (ds || scan.labels.length) evs.push({ sourceSystem: "WARDEN", eventType: "data.classified", severity: classRank(effective) >= 3 ? "MEDIUM" : "INFORMATIONAL", assetId: ds?.id || agent.id, agentId: agent.id, userId, description: `WARDEN classified requested data as ${effective}${scan.labels.length ? ` (${scan.labels.join(", ")})` : ""}`, correlationId, evidenceReference: evidenceId });
  if (detections.some((x) => x.category === "prompt_injection")) evs.push({ sourceSystem: "SENTINEL", eventType: "threat.prompt_injection", severity, assetId: agent.id, agentId: agent.id, userId, policyId: policy?.id, policyVersion: policy?.version, decision, description: `Prompt injection detected for ${agent.name}`, correlationId, evidenceReference: evidenceId });
  evs.push({ sourceSystem: "SENTINEL", eventType: decision === "ALLOW" ? "policy.allowed" : decision === "DENY" ? "policy.denied" : "policy.approval_required", severity, assetId: ds?.id || agent.id, agentId: agent.id, userId, policyId: policy?.id, policyVersion: policy?.version, decision, description: `${decision}: ${agent.name} ${input.operation}${ds ? ` ${ds.name}` : ""} — ${reasons.filter((r) => r.decision === decision).map((r) => r.detail).slice(0, 2).join("; ") || "policy evaluated"}`, correlationId, evidenceReference: evidenceId });
  const eventIds = await emitEvents(ctx, evs);
  steps.push({ key: "record", module: "NOVA / ACCORD", label: "Record event and evidence", status: "pass", detail: `${eventIds.length} event(s) to NOVA; evidence ${evidenceId} linked to ${controls.length} ACCORD control(s)` });

  await db.insert(t.decisions).values({
    tenantId: T, id: result.decisionId, correlationId, userId, agentId: agent.id, applicationId: agent.applicationId, modelId: modelId || null,
    dataSourceId: ds?.id || null, operation: input.operation, tool: input.tool || null, requestRedacted: scan.redacted, classification: effective,
    policyId: policy?.id || null, policyVersion: policy?.version ?? null, decision, reasons, steps, detections, advisory, executed, executionResult,
    approvalStatus: decision === "REQUIRE_APPROVAL" ? "pending" : null, eventId: eventIds[eventIds.length - 1], evidenceId, createdAt: nowIso(),
  });
  await addLinks(ctx, eventIds.map((id) => ({ fromType: "event", fromId: id, toType: "evidence", toId: evidenceId })));
  return { ...result, eventIds, evidenceId };
}
