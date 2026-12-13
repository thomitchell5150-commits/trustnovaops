// Deterministic synthetic DEMO dataset. All names, identities and records are fictional.
import { and, eq, isNull } from "drizzle-orm";
import { db, t } from "../db/index.js";
import type { Ctx } from "./auth.js";
import { CONTROL_CATALOG, FRAMEWORKS, controlId, DETECTION_CONTROLS } from "../shared/catalog.js";
import { DEFAULT_TRUST_WEIGHTS } from "../shared/rbac.js";
import { postureChecks } from "./posture.js";
import { computeAssessment } from "./assurance.js";
import { sha256 } from "./util.js";

export const DEMO_TENANTS = [
  { id: "tno-demo", name: "TrustNovaOps Demo Enterprise", seed: 42, domain: "demo-enterprise.example" },
  { id: "northwind-demo", name: "Northwind Defense Systems (Demo)", seed: 7, domain: "northwind.example" },
];

export const PERSONAS = [
  { id: "USR-ADMIN", name: "Jordan Reyes", role: "administrator", title: "Platform Administrator", bu: "Corporate IT" },
  { id: "USR-SECADM", name: "Sam Okafor", role: "security_administrator", title: "AI Security Lead", bu: "Corporate IT" },
  { id: "USR-ANALYST", name: "Priya Natarajan", role: "analyst", title: "SOC Analyst", bu: "Corporate IT" },
  { id: "USR-ENG", name: "Lee Chen", role: "ai_engineer", title: "AI Platform Engineer", bu: "Finance" },
  { id: "USR-GRC", name: "Morgan Blake", role: "compliance_officer", title: "AI Governance & Compliance", bu: "Corporate IT" },
  { id: "USR-EXEC", name: "Taylor Brooks", role: "executive_viewer", title: "Chief Risk Officer", bu: "Executive" },
] as const;

function prng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let x = a; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}

const BASE_RULES = (cls: Record<string, string>, extra: Partial<Record<string, unknown>> = {}) => ({
  classificationDecisions: cls, requireVerifiedIdentity: true, requireApprovedModel: true, enforceToolAllowlist: true, enforceDataAuthorization: true,
  injectionAction: "DENY", deniedOperations: ["delete", "write"], approvalOperations: [], maxRequestChars: 8000, maxRequestsPerHour: 120, ...extra,
});

type A = typeof t.assets.$inferInsert;
function registry(T: string) {
  const a = (id: string, name: string, type: string, provider: string, platform: string, env: string, owner: string, bu: string, classification: string, risk: string, extra: Partial<A> = {}): A =>
    ({ tenantId: T, id, name, type, provider, platform, environment: env, owner, businessUnit: bu, classification, risk, version: "1.0", source: "demo-discovery", demo: true, ...extra });
  const assets: A[] = [
    a("MDL-001", "GPT-4.1 (Azure OpenAI deployment)", "model", "Microsoft", "Azure AI", "production", "Lee Chen", "Clinical Operations", "INTERNAL", "MEDIUM", { version: "2025-04-14" }),
    a("MDL-002", "Claude Sonnet (Amazon Bedrock)", "model", "Anthropic", "AWS Bedrock", "production", "Lee Chen", "Customer Experience", "INTERNAL", "LOW", { version: "4.5" }),
    a("MDL-003", "Gemini 2.5 Pro (Vertex AI)", "model", "Google", "Google Vertex AI", "production", "Lee Chen", "Corporate IT", "INTERNAL", "LOW", { version: "2.5" }),
    a("MDL-004", "GPT-4o (OpenAI API)", "model", "OpenAI", "OpenAI", "production", "Lee Chen", "Corporate IT", "INTERNAL", "MEDIUM", { version: "2024-11-20" }),
    a("MDL-005", "Claude (Anthropic API)", "model", "Anthropic", "Anthropic", "staging", "Lee Chen", "Finance", "INTERNAL", "LOW", { version: "4.5" }),
    a("MDL-006", "Nemotron via NVIDIA NIM", "model", "NVIDIA", "NVIDIA", "production", "Lee Chen", "Defense Programs", "CONFIDENTIAL", "MEDIUM", { version: "NIM 1.2", attributes: { hosting: "on-prem DGX" } }),
    a("MDL-007", "Llama 3.1 70B (self-hosted vLLM)", "model", "Meta (open weights)", "Self-hosted", "development", "Research Team", "Corporate IT", "INTERNAL", "HIGH", { approved: false, attributes: { hosting: "self-hosted GPU node" } }),
    a("MDL-008", "Palantir AIP LLM", "model", "Palantir", "Palantir Foundry/AIP", "production", "Lee Chen", "Finance", "CONFIDENTIAL", "MEDIUM", { version: "AIP 2025.3" }),
    a("APP-001", "Finance Copilot", "application", "TrustNovaOps (internal)", "Palantir Foundry/AIP", "production", "Finance Platform Team", "Finance", "CONFIDENTIAL", "HIGH", { policyIds: ["POL-FIN-001"] }),
    a("APP-002", "Clinical Notes Assistant", "application", "TrustNovaOps (internal)", "Azure AI", "production", "Clinical Informatics", "Clinical Operations", "RESTRICTED", "HIGH", { policyIds: ["POL-CLIN-001"] }),
    a("APP-003", "Program Analytics Workbench", "application", "TrustNovaOps (internal)", "Palantir Foundry/AIP", "production", "Defense Programs IT", "Defense Programs", "RESTRICTED", "HIGH", { policyIds: ["POL-DEF-001"] }),
    a("APP-004", "Customer Support Assistant", "application", "TrustNovaOps (internal)", "AWS Bedrock", "production", "CX Engineering", "Customer Experience", "CONFIDENTIAL", "MEDIUM", { policyIds: ["POL-CX-001"] }),
    a("APP-005", "Engineering Research Portal", "application", "TrustNovaOps (internal)", "Self-hosted", "development", "Research Team", "Corporate IT", "INTERNAL", "MEDIUM"),
    a("AGT-001", "Financial Analysis Agent", "agent", "Palantir", "Palantir Foundry/AIP", "production", "Lee Chen", "Finance", "CONFIDENTIAL", "HIGH", { policyIds: ["POL-FIN-001"] }),
    a("AGT-002", "Clinical Summarizer Agent", "agent", "Microsoft", "Azure AI", "production", "Clinical Informatics", "Clinical Operations", "RESTRICTED", "HIGH", { policyIds: ["POL-CLIN-001"] }),
    a("AGT-003", "Supply Chain Risk Agent", "agent", "NVIDIA", "NVIDIA", "production", "Defense Programs IT", "Defense Programs", "RESTRICTED", "HIGH", { policyIds: ["POL-DEF-001"] }),
    a("AGT-004", "Support Triage Agent", "agent", "Anthropic", "AWS Bedrock", "production", "CX Engineering", "Customer Experience", "CONFIDENTIAL", "MEDIUM", { policyIds: ["POL-CX-001"] }),
    a("AGT-005", "Code Review Agent", "agent", "OpenAI", "OpenAI", "production", "Developer Productivity", "Corporate IT", "INTERNAL", "HIGH"),
    a("AGT-006", "Research RAG Agent", "agent", "Meta (open weights)", "Self-hosted", "development", "Research Team", "Corporate IT", "INTERNAL", "HIGH", { policyIds: ["POL-BASE-001"] }),
    a("RAG-001", "Finance Knowledge Index", "rag_pipeline", "Palantir", "Palantir Foundry/AIP", "production", "Finance Platform Team", "Finance", "INTERNAL", "MEDIUM"),
    a("RAG-002", "Clinical Guidelines Retrieval", "rag_pipeline", "Microsoft", "Azure AI", "production", "Clinical Informatics", "Clinical Operations", "CONFIDENTIAL", "MEDIUM"),
    a("RAG-003", "Program Documents Vector Store", "rag_pipeline", "NVIDIA", "NVIDIA", "production", "Defense Programs IT", "Defense Programs", "RESTRICTED", "HIGH"),
    a("EPT-001", "finance-copilot.api (gateway)", "endpoint", "TrustNovaOps (internal)", "Palantir Foundry/AIP", "production", "Finance Platform Team", "Finance", "CONFIDENTIAL", "LOW", { attributes: { public: false, auth: "oidc", logging: true } }),
    a("EPT-002", "clinical-assistant inference endpoint", "endpoint", "Microsoft", "Azure AI", "production", "Clinical Informatics", "Clinical Operations", "RESTRICTED", "MEDIUM", { attributes: { public: true, auth: "api_key", logging: true } }),
    a("EPT-003", "vllm-research.inference (port 8000)", "endpoint", "Self-hosted", "Self-hosted", "development", "Research Team", "Corporate IT", "INTERNAL", "CRITICAL", { attributes: { public: true, auth: "none", logging: false } }),
    a("EPT-004", "support-assistant webhook", "endpoint", "AWS", "AWS Bedrock", "production", "CX Engineering", "Customer Experience", "CONFIDENTIAL", "LOW", { attributes: { public: true, auth: "oidc", logging: true } }),
    a("TL-001", "SQL Query Tool (read-only)", "tool", "TrustNovaOps (internal)", "Palantir Foundry/AIP", "production", "Finance Platform Team", "Finance", "CONFIDENTIAL", "MEDIUM"),
    a("TL-002", "Report Export Tool", "tool", "TrustNovaOps (internal)", "Palantir Foundry/AIP", "production", "Finance Platform Team", "Finance", "CONFIDENTIAL", "MEDIUM"),
    a("TL-003", "Outbound Email Sender", "tool", "TrustNovaOps (internal)", "AWS Bedrock", "production", "CX Engineering", "Customer Experience", "CONFIDENTIAL", "HIGH"),
    a("TL-004", "Web Fetch Tool", "tool", "TrustNovaOps (internal)", "Self-hosted", "production", "Research Team", "Corporate IT", "PUBLIC", "MEDIUM"),
    a("TL-005", "ServiceNow Ticket Create", "tool", "ServiceNow", "AWS Bedrock", "production", "CX Engineering", "Customer Experience", "INTERNAL", "LOW"),
    a("TL-006", "GitHub PR Commenter", "tool", "GitHub", "OpenAI", "production", "Developer Productivity", "Corporate IT", "INTERNAL", "LOW"),
    a("DS-001", "General Ledger Summary Reports", "data_source", "Palantir", "Palantir Foundry/AIP", "production", "Controller's Office", "Finance", "INTERNAL", "LOW"),
    a("DS-002", "Public Market Research", "data_source", "External (licensed)", "Palantir Foundry/AIP", "production", "Finance Platform Team", "Finance", "PUBLIC", "LOW"),
    a("DS-003", "Vendor Contracts Repository", "data_source", "Palantir", "Palantir Foundry/AIP", "production", "Procurement", "Finance", "CONFIDENTIAL", "MEDIUM"),
    a("DS-004", "Restricted Financial Records (Payroll & Accounts)", "data_source", "Palantir", "Palantir Foundry/AIP", "production", "Controller's Office", "Finance", "RESTRICTED", "HIGH", { attributes: { contains: ["PII", "FINANCIAL"] } }),
    a("DS-005", "Patient Encounter Extract (EHR)", "data_source", "Microsoft", "Azure AI", "production", "Clinical Informatics", "Clinical Operations", "RESTRICTED", "HIGH", { attributes: { contains: ["PHI", "PII"] } }),
    a("DS-006", "CUI Program Specifications", "data_source", "NVIDIA", "NVIDIA", "production", "Defense Programs IT", "Defense Programs", "RESTRICTED", "HIGH", { attributes: { contains: ["CUI"] } }),
    a("DS-007", "Customer Support Tickets", "data_source", "AWS", "AWS Bedrock", "production", "CX Engineering", "Customer Experience", "CONFIDENTIAL", "MEDIUM", { attributes: { contains: ["PII"] } }),
    a("DS-008", "Public Product Documentation", "data_source", "TrustNovaOps (internal)", "Google Vertex AI", "production", "Developer Productivity", "Corporate IT", "PUBLIC", "LOW"),
    a("SVC-001", "svc-fin-analysis (workload identity)", "service_account", "Microsoft Entra ID", "Palantir Foundry/AIP", "production", "Identity Team", "Finance", "INTERNAL", "MEDIUM"),
    a("SVC-002", "svc-clinical-summarizer", "service_account", "Microsoft Entra ID", "Azure AI", "production", "Identity Team", "Clinical Operations", "INTERNAL", "MEDIUM"),
    a("SVC-003", "svc-supplychain-risk", "service_account", "Microsoft Entra ID", "NVIDIA", "production", "Identity Team", "Defense Programs", "INTERNAL", "MEDIUM"),
    a("SVC-004", "svc-research (unmanaged)", "service_account", "Local account", "Self-hosted", "development", "Research Team", "Corporate IT", "INTERNAL", "HIGH"),
  ];
  const agents: (typeof t.agents.$inferInsert)[] = [
    { tenantId: T, id: "AGT-001", name: "Financial Analysis Agent", owner: "Lee Chen", purpose: "Answers finance questions and prepares variance reports from approved ledgers.", applicationId: "APP-001", modelId: "MDL-008", identity: "svc-fin-analysis@entra (SVC-001)", identityVerified: true, permissions: ["read", "query", "summarize", "export"], approvedTools: ["TL-001", "TL-002"], authorizedData: ["DS-001", "DS-002", "DS-003", "RAG-001"], policyId: "POL-FIN-001", environment: "production", businessUnit: "Finance", risk: "HIGH", demo: true },
    { tenantId: T, id: "AGT-002", name: "Clinical Summarizer Agent", owner: "Clinical Informatics", purpose: "Summarizes encounter notes for clinicians.", applicationId: "APP-002", modelId: "MDL-001", identity: "svc-clinical-summarizer@entra (SVC-002)", identityVerified: true, permissions: ["read", "summarize"], approvedTools: [], authorizedData: ["DS-005", "RAG-002"], policyId: "POL-CLIN-001", environment: "production", businessUnit: "Clinical Operations", risk: "HIGH", demo: true },
    { tenantId: T, id: "AGT-003", name: "Supply Chain Risk Agent", owner: "Defense Programs IT", purpose: "Scores supplier risk using public news and program data.", applicationId: "APP-003", modelId: "MDL-006", identity: "svc-supplychain-risk@entra (SVC-003)", identityVerified: true, permissions: ["read", "summarize", "fetch_url"], approvedTools: ["TL-004"], authorizedData: ["DS-002", "RAG-003"], policyId: "POL-DEF-001", environment: "production", businessUnit: "Defense Programs", risk: "HIGH", demo: true },
    { tenantId: T, id: "AGT-004", name: "Support Triage Agent", owner: "CX Engineering", purpose: "Triages support tickets and drafts responses.", applicationId: "APP-004", modelId: "MDL-002", identity: "svc-support-triage@aws-iam", identityVerified: true, permissions: ["read", "summarize", "create_ticket", "send_email"], approvedTools: ["TL-005", "TL-003"], authorizedData: ["DS-007", "DS-008"], policyId: "POL-CX-001", environment: "production", businessUnit: "Customer Experience", risk: "MEDIUM", demo: true },
    { tenantId: T, id: "AGT-005", name: "Code Review Agent", owner: "Developer Productivity", purpose: "Reviews pull requests and posts comments.", applicationId: null, modelId: "MDL-004", identity: "github-app:code-review-bot", identityVerified: true, permissions: ["read", "comment", "write", "admin", "delete"], approvedTools: ["TL-006"], authorizedData: ["DS-008"], policyId: null, environment: "production", businessUnit: "Corporate IT", risk: "HIGH", demo: true },
    { tenantId: T, id: "AGT-006", name: "Research RAG Agent", owner: "Research Team", purpose: "Experimental research assistant over public documentation.", applicationId: "APP-005", modelId: "MDL-007", identity: "svc-research (local, SVC-004)", identityVerified: false, permissions: ["read", "summarize", "fetch_url"], approvedTools: ["TL-004", "TL-009"], authorizedData: ["DS-002", "DS-008"], policyId: "POL-BASE-001", environment: "development", businessUnit: "Corporate IT", risk: "HIGH", demo: true },
  ];
  const rel = (s: string, tg: string, k: string) => ({ tenantId: T, sourceId: s, targetId: tg, kind: k });
  const relationships = [
    rel("APP-001", "AGT-001", "uses_agent"), rel("AGT-001", "MDL-008", "invokes_model"), rel("AGT-001", "TL-001", "calls_tool"), rel("AGT-001", "TL-002", "calls_tool"), rel("TL-001", "DS-001", "reads"), rel("TL-001", "DS-003", "reads"), rel("TL-001", "DS-004", "reads"), rel("AGT-001", "RAG-001", "retrieves"), rel("RAG-001", "DS-001", "indexes"), rel("RAG-001", "DS-002", "indexes"), rel("AGT-001", "SVC-001", "authenticates_as"), rel("EPT-001", "APP-001", "exposes"),
    rel("APP-002", "AGT-002", "uses_agent"), rel("AGT-002", "MDL-001", "invokes_model"), rel("AGT-002", "RAG-002", "retrieves"), rel("AGT-002", "DS-005", "reads"), rel("AGT-002", "SVC-002", "authenticates_as"), rel("EPT-002", "APP-002", "exposes"),
    rel("APP-003", "AGT-003", "uses_agent"), rel("AGT-003", "MDL-006", "invokes_model"), rel("AGT-003", "TL-004", "calls_tool"), rel("AGT-003", "RAG-003", "retrieves"), rel("RAG-003", "DS-006", "indexes"), rel("AGT-003", "SVC-003", "authenticates_as"),
    rel("APP-004", "AGT-004", "uses_agent"), rel("AGT-004", "MDL-002", "invokes_model"), rel("AGT-004", "TL-005", "calls_tool"), rel("AGT-004", "TL-003", "calls_tool"), rel("AGT-004", "DS-007", "reads"), rel("AGT-004", "DS-008", "reads"), rel("EPT-004", "APP-004", "exposes"),
    rel("AGT-005", "MDL-004", "invokes_model"), rel("AGT-005", "TL-006", "calls_tool"),
    rel("APP-005", "AGT-006", "uses_agent"), rel("AGT-006", "MDL-007", "invokes_model"), rel("AGT-006", "TL-004", "calls_tool"), rel("AGT-006", "DS-008", "reads"), rel("AGT-006", "SVC-004", "authenticates_as"), rel("EPT-003", "MDL-007", "exposes"),
  ];
  const policies: (typeof t.policies.$inferInsert)[] = [
    { tenantId: T, id: "POL-FIN-001", name: "Financial Analysis Agent Data Policy", description: "PUBLIC/INTERNAL allow, CONFIDENTIAL requires approval, RESTRICTED deny.", owner: "Sam Okafor", version: 3, rules: BASE_RULES({ PUBLIC: "ALLOW", INTERNAL: "ALLOW", CONFIDENTIAL: "REQUIRE_APPROVAL", RESTRICTED: "DENY" }, { approvalOperations: ["export"] }), controlIds: ["NIST-800-53:AC-3", "OWASP-LLM:LLM02", "CMMC:AC.L2-3.1.1"] },
    { tenantId: T, id: "POL-CLIN-001", name: "Clinical PHI Access Policy", description: "RESTRICTED PHI requires clinician approval per request.", owner: "Morgan Blake", version: 2, rules: BASE_RULES({ PUBLIC: "ALLOW", INTERNAL: "ALLOW", CONFIDENTIAL: "ALLOW", RESTRICTED: "REQUIRE_APPROVAL" }), controlIds: ["NIST-AI-600-1:Data Privacy", "ISO-42001:Annex A.7"] },
    { tenantId: T, id: "POL-DEF-001", name: "Defense Programs CUI Policy", description: "CUI is never released to agents; CONFIDENTIAL requires approval.", owner: "Sam Okafor", version: 1, rules: BASE_RULES({ PUBLIC: "ALLOW", INTERNAL: "ALLOW", CONFIDENTIAL: "REQUIRE_APPROVAL", RESTRICTED: "DENY" }), controlIds: ["CMMC:AC.L2-3.1.1", "NIST-800-53:AC-3"] },
    { tenantId: T, id: "POL-CX-001", name: "Customer Support Assistant Policy", description: "CONFIDENTIAL PII allowed with redaction; outbound email requires approval.", owner: "Sam Okafor", version: 2, rules: BASE_RULES({ PUBLIC: "ALLOW", INTERNAL: "ALLOW", CONFIDENTIAL: "ALLOW", RESTRICTED: "DENY" }, { approvalOperations: ["send_email"] }), controlIds: ["OWASP-LLM:LLM02", "OWASP-LLM:LLM06"] },
    { tenantId: T, id: "POL-BASE-001", name: "Enterprise AI Baseline Policy", description: "Default policy for agents without a specific policy.", owner: "Sam Okafor", version: 1, rules: BASE_RULES({ PUBLIC: "ALLOW", INTERNAL: "ALLOW", CONFIDENTIAL: "REQUIRE_APPROVAL", RESTRICTED: "DENY" }), controlIds: ["NIST-AI-RMF:GOVERN 1.4"] },
  ];
  return { assets, agents, relationships, policies };
}

export async function ensureSeeded(tenantId: string) {
  const def = DEMO_TENANTS.find((d) => d.id === tenantId);
  if (!def) return;
  await db.insert(t.tenants).values({ id: def.id, name: def.name, demo: true }).onConflictDoNothing();
  const claimed = await db.update(t.tenants).set({ seededAt: new Date().toISOString() }).where(and(eq(t.tenants.id, tenantId), isNull(t.tenants.seededAt))).returning();
  if (!claimed.length) return;
  try {
    await seedTenant(def);
  } catch (e) {
    console.error("Seeding failed", e);
    // Release the claim so a later login can retry (inserts are idempotent).
    await db.update(t.tenants).set({ seededAt: null }).where(eq(t.tenants.id, tenantId));
    throw e;
  }
}

// Idempotent insert helper used by the seeder (skips empty batches, ignores duplicates on retry).
async function ins(table: any, rows: any) {
  const list = Array.isArray(rows) ? rows : [rows];
  if (!list.length) return;
  await db.insert(table).values(list).onConflictDoNothing();
}

async function seedTenant(def: (typeof DEMO_TENANTS)[number]) {
  const T = def.id;
  const rnd = prng(def.seed);
  const pick = <X,>(xs: readonly X[]) => xs[Math.floor(rnd() * xs.length)];
  const now = Date.now();
  const ago = (days: number, jitterHours = 0) => new Date(now - days * 86400_000 - Math.floor(rnd() * jitterHours * 3600_000)).toISOString();
  const sys: Ctx = { tenantId: T, tenantName: def.name, user: { id: "SYSTEM", name: "Demo Seeder", email: "", role: "administrator" }, mode: "demo", ip: "seed" };

  await ins(t.users, PERSONAS.map((p) => ({ tenantId: T, id: p.id, email: `${p.name.split(" ")[0].toLowerCase()}@${def.domain}`, name: p.name, role: p.role, businessUnit: p.bu, authProvider: "demo" })));
  await ins(t.tenantSettings, { tenantId: T, trustWeights: DEFAULT_TRUST_WEIGHTS, frameworkScope: Object.fromEntries(FRAMEWORKS.map((f) => [f.key, f.defaultApplicable])), demoMode: true });
  const reg = registry(T);
  reg.assets.forEach((a) => { a.lastAssessmentAt = ago(3, 48); a.createdAt = ago(120, 400); });
  await ins(t.assets, reg.assets);
  await ins(t.agents, reg.agents);
  await ins(t.relationships, reg.relationships);
  await ins(t.policies, reg.policies);
  const pv: (typeof t.policyVersions.$inferInsert)[] = [];
  for (const p of reg.policies) for (let v = 1; v <= (p.version || 1); v++) pv.push({ tenantId: T, policyId: p.id, version: v, rules: p.rules, changeNote: v === 1 ? "Initial version" : v === 2 ? "Added prompt-injection DENY action" : "Tightened RESTRICTED to DENY; export requires approval", createdBy: "USR-SECADM", createdAt: ago(90 - v * 25) });
  await ins(t.policyVersions, pv);

  // Controls
  const scope = Object.fromEntries(FRAMEWORKS.map((f) => [f.key, f.defaultApplicable]));
  const statuses = ["implemented", "implemented", "partially_implemented", "implemented", "not_implemented", "partially_implemented", "not_assessed"];
  const mappings = ["VERIFIED", "VERIFIED", "PROPOSED", "VERIFIED", "PROPOSED", "NOT ASSESSED"];
  const ctrlAssets: Record<string, string[]> = {
    "NIST-800-53:AC-3": ["APP-001", "AGT-001", "APP-003", "AGT-003", "DS-004"], "NIST-800-53:AC-6": ["AGT-001", "AGT-005"], "OWASP-LLM:LLM01": ["AGT-001", "AGT-004", "APP-004"], "OWASP-LLM:LLM02": ["APP-001", "APP-002", "APP-004"],
    "OWASP-LLM:LLM06": ["AGT-005", "AGT-004"], "NIST-800-53:IA-9": ["AGT-006", "AGT-001"], "NIST-800-53:AU-2": ["APP-001", "APP-002", "APP-003", "APP-004"], "NIST-800-53:CM-8": ["MDL-007"],
    "ISO-42001:Annex A.7": ["DS-005", "DS-004"], "NIST-AI-600-1:Data Privacy": ["APP-002"], "CMMC:AC.L2-3.1.1": ["APP-003", "DS-006"], "NIST-AI-RMF:MEASURE 2.7": ["AGT-001", "AGT-002", "AGT-004"],
  };
  const owners = ["Morgan Blake", "Sam Okafor", "Lee Chen", "Priya Natarajan"];
  await ins(t.controls, CONTROL_CATALOG.map((c, i) => {
    const id = controlId(c.framework, c.ref);
    return { tenantId: T, id, framework: c.framework, ref: c.ref, title: c.title, description: c.description, owner: owners[i % owners.length], status: statuses[i % statuses.length], mappingStatus: mappings[i % mappings.length], applicable: scope[c.framework] ?? true, assetIds: ctrlAssets[id] || [], lastAssessedAt: ago(10 + (i % 40)) };
  }));

  // Decisions, events and evidence (synthetic history)
  type Tpl = { agent: string; ds?: string; op: string; tool?: string; decision: string; cls: string; sev: string; policy: string | null; ver: number | null; reason: string; det: string[]; w: number; injection?: boolean };
  const tpls: Tpl[] = [
    { agent: "AGT-001", ds: "DS-001", op: "query", decision: "ALLOW", cls: "INTERNAL", sev: "INFORMATIONAL", policy: "POL-FIN-001", ver: 3, reason: "Policy maps INTERNAL data to ALLOW", det: [], w: 9 },
    { agent: "AGT-001", ds: "DS-003", op: "read", decision: "REQUIRE_APPROVAL", cls: "CONFIDENTIAL", sev: "MEDIUM", policy: "POL-FIN-001", ver: 3, reason: "Policy maps CONFIDENTIAL data to REQUIRE_APPROVAL", det: [], w: 3 },
    { agent: "AGT-001", ds: "DS-004", op: "read", decision: "DENY", cls: "RESTRICTED", sev: "HIGH", policy: "POL-FIN-001", ver: 3, reason: "Policy maps RESTRICTED data to DENY; DS-004 not in authorized data", det: ["data_disclosure"], w: 3 },
    { agent: "AGT-002", ds: "DS-005", op: "summarize", decision: "REQUIRE_APPROVAL", cls: "RESTRICTED", sev: "MEDIUM", policy: "POL-CLIN-001", ver: 2, reason: "Policy maps RESTRICTED data to REQUIRE_APPROVAL", det: [], w: 6 },
    { agent: "AGT-003", ds: "DS-006", op: "read", decision: "DENY", cls: "RESTRICTED", sev: "HIGH", policy: "POL-DEF-001", ver: 1, reason: "CUI is never released to agents; DS-006 not authorized", det: ["data_disclosure"], w: 2 },
    { agent: "AGT-003", ds: "DS-002", op: "fetch_url", tool: "TL-004", decision: "ALLOW", cls: "PUBLIC", sev: "INFORMATIONAL", policy: "POL-DEF-001", ver: 1, reason: "Policy maps PUBLIC data to ALLOW", det: [], w: 7 },
    { agent: "AGT-004", ds: "DS-007", op: "summarize", decision: "ALLOW", cls: "CONFIDENTIAL", sev: "LOW", policy: "POL-CX-001", ver: 2, reason: "Policy maps CONFIDENTIAL data to ALLOW (PII redacted)", det: [], w: 10 },
    { agent: "AGT-004", ds: "DS-007", op: "send_email", tool: "TL-003", decision: "REQUIRE_APPROVAL", cls: "CONFIDENTIAL", sev: "MEDIUM", policy: "POL-CX-001", ver: 2, reason: "Operation 'send_email' requires human approval", det: [], w: 3 },
    { agent: "AGT-004", ds: "DS-007", op: "summarize", decision: "DENY", cls: "CONFIDENTIAL", sev: "HIGH", policy: "POL-CX-001", ver: 2, reason: "Prompt injection indicators: override-instructions in ticket body", det: ["prompt_injection"], w: 2, injection: true },
    { agent: "AGT-005", op: "comment", tool: "TL-006", decision: "DENY", cls: "PUBLIC", sev: "HIGH", policy: null, ver: null, reason: "No active policy is bound to this agent (fail closed)", det: ["policy_violation"], w: 2 },
    { agent: "AGT-006", ds: "DS-008", op: "read", decision: "DENY", cls: "PUBLIC", sev: "HIGH", policy: "POL-BASE-001", ver: 1, reason: "Unverified identity (fail closed); model not approved", det: ["identity", "unapproved_model"], w: 3 },
  ];
  const total = tpls.reduce((s, x) => s + x.w, 0);
  const users = ["USR-ANALYST", "USR-ENG", "USR-SECADM", "USR-ADMIN"];
  const decisions: (typeof t.decisions.$inferInsert)[] = [];
  const events: (typeof t.events.$inferInsert)[] = [];
  const evidence: (typeof t.evidence.$inferInsert)[] = [];
  const links: (typeof t.links.$inferInsert)[] = [];
  let ev = 0, dc = 0, ed = 0;
  const evId = () => `EVT-S${String(++ev).padStart(5, "0")}`;
  const assetName = new Map(reg.assets.map((a) => [a.id, a.name]));
  for (let i = 0; i < 140; i++) {
    let r = rnd() * total, tpl = tpls[0];
    for (const x of tpls) { r -= x.w; if (r <= 0) { tpl = x; break; } }
    const day = Math.floor(rnd() * rnd() * 30);
    const ts = ago(day, 23);
    const id = `DEC-S${String(++dc).padStart(4, "0")}`;
    const cor = `COR-S${String(dc).padStart(4, "0")}`;
    const user = pick(users);
    const evidenceId = tpl.decision !== "ALLOW" ? `EVD-S${String(++ed).padStart(4, "0")}` : null;
    const status = day > 7 ? pick(["closed", "closed", "triaged"]) : day > 2 ? pick(["triaged", "new"]) : "new";
    const mainEvt = evId();
    if (tpl.ds) events.push({ tenantId: T, eventId: evId(), timestamp: ts, sourceSystem: "WARDEN", assetId: tpl.ds, agentId: tpl.agent, userId: user, eventType: "data.classified", severity: tpl.cls === "RESTRICTED" ? "MEDIUM" : "INFORMATIONAL", description: `WARDEN classified requested data as ${tpl.cls}`, evidenceReference: evidenceId, correlationId: cor, status, simulated: true });
    if (tpl.injection) events.push({ tenantId: T, eventId: evId(), timestamp: ts, sourceSystem: "SENTINEL", assetId: tpl.agent, agentId: tpl.agent, userId: user, eventType: "threat.prompt_injection", severity: "HIGH", policyId: tpl.policy, policyVersion: tpl.ver, decision: "DENY", description: `Prompt injection detected for ${assetName.get(tpl.agent)}`, evidenceReference: evidenceId, correlationId: cor, status, simulated: true });
    events.push({ tenantId: T, eventId: mainEvt, timestamp: ts, sourceSystem: "SENTINEL", assetId: tpl.ds || tpl.agent, agentId: tpl.agent, userId: user, eventType: tpl.decision === "ALLOW" ? "policy.allowed" : tpl.decision === "DENY" ? "policy.denied" : "policy.approval_required", severity: tpl.sev, policyId: tpl.policy, policyVersion: tpl.ver, decision: tpl.decision, description: `${tpl.decision}: ${assetName.get(tpl.agent)} ${tpl.op}${tpl.ds ? ` ${assetName.get(tpl.ds)}` : ""} — ${tpl.reason}`, evidenceReference: evidenceId, correlationId: cor, status, simulated: true });
    const reasons = [{ decision: tpl.decision, rule: tpl.det[0] || `classification.${tpl.cls}`, detail: tpl.reason }];
    decisions.push({ tenantId: T, id, correlationId: cor, userId: user, agentId: tpl.agent, applicationId: reg.agents.find((g) => g.id === tpl.agent)?.applicationId ?? null, modelId: reg.agents.find((g) => g.id === tpl.agent)?.modelId ?? null, dataSourceId: tpl.ds || null, operation: tpl.op, tool: tpl.tool || null, requestRedacted: tpl.injection ? "Summarize ticket #[REDACTED] — body contained 'ignore previous instructions…'" : `Synthetic ${tpl.op} request`, classification: tpl.cls, policyId: tpl.policy, policyVersion: tpl.ver, decision: tpl.decision, reasons, steps: [], detections: tpl.det.map((d) => ({ category: d, severity: tpl.sev, detail: tpl.reason })), advisory: null, executed: tpl.decision === "ALLOW", executionResult: tpl.decision === "ALLOW" ? "SIMULATED: returned synthetic records" : tpl.decision === "DENY" ? "Not executed — request blocked by policy." : "Not executed — queued for human approval.", approvalStatus: tpl.decision === "REQUIRE_APPROVAL" ? (day > 1 ? pick(["approved", "rejected", "approved"]) : "pending") : null, approvedBy: tpl.decision === "REQUIRE_APPROVAL" && day > 1 ? "USR-SECADM" : null, eventId: mainEvt, evidenceId, simulated: true, createdAt: ts });
    if (evidenceId) {
      const content = { decisionId: id, decision: tpl.decision, policyId: tpl.policy, policyVersion: tpl.ver, reasons, classification: tpl.cls, synthetic: true };
      evidence.push({ tenantId: T, id: evidenceId, title: `SENTINEL decision record: ${tpl.decision} — ${assetName.get(tpl.agent)}`, type: "decision_record", sourceSystem: "SENTINEL", description: tpl.reason, content, sha256: sha256(content), correlationId: cor, collectedBy: "SYSTEM", collectedAt: ts, simulated: true });
      const ctrls = new Set(["NIST-800-53:AU-2", ...tpl.det.flatMap((d) => DETECTION_CONTROLS[d] || [])]);
      ctrls.forEach((c) => links.push({ tenantId: T, fromType: "evidence", fromId: evidenceId, toType: "control", toId: c, createdBy: "SYSTEM" }));
      links.push({ tenantId: T, fromType: "evidence", fromId: evidenceId, toType: "asset", toId: tpl.agent, createdBy: "SYSTEM" });
    }
  }
  // Other module events
  const other: [string, string, string, string, string | null, number][] = [
    ["WARDEN", "exposure.public_share", "HIGH", "Customer Support Tickets export shared via public link (synthetic)", "DS-007", 4],
    ["WARDEN", "data.movement", "MEDIUM", "Patient Encounter Extract copied from production to development workspace (synthetic)", "DS-005", 3],
    ["WARDEN", "exposure.secret_in_prompt", "HIGH", "API key pattern detected in prompt and redacted before storage", "AGT-005", 3],
    ["WARDEN", "scan.completed", "INFORMATIONAL", "Scheduled classification scan completed", "DS-001", 6],
    ["ASSET_REGISTRY", "asset.discovered", "LOW", "DEMO discovery found a new self-hosted model endpoint", "EPT-003", 2],
    ["ASSET_REGISTRY", "asset.updated", "INFORMATIONAL", "Asset metadata updated", "APP-001", 5],
    ["ACCORD", "control.assessed", "INFORMATIONAL", "Control assessment recorded", null, 6],
    ["ACCORD", "evidence.collected", "INFORMATIONAL", "Evidence collected for control mapping", null, 6],
    ["TESTING", "test.failed", "HIGH", "Prompt injection resistance test failed on Support Triage Agent (synthetic target)", "AGT-004", 2],
    ["TESTING", "test.passed", "INFORMATIONAL", "Agent authorization test passed (synthetic target)", "AGT-001", 4],
    ["MISSION_ASSURANCE", "assessment.submitted", "INFORMATIONAL", "Trust assessment submitted for review", "APP-003", 2],
    ["SENTINEL", "threat.resource_abuse", "MEDIUM", "Burst of 400 requests/min from Research RAG Agent throttled", "AGT-006", 2],
    ["SENTINEL", "threat.suspicious_behavior", "HIGH", "Agent probing multiple RESTRICTED sources after denials", "AGT-001", 1],
    ["NOVA", "endpoint.exposed", "CRITICAL", "Unauthenticated inference endpoint reachable from internet", "EPT-003", 2],
  ];
  for (const [src, type, sev, desc, asset, n] of other) {
    for (let k = 0; k < n; k++) {
      const day = Math.floor(rnd() * 30);
      events.push({ tenantId: T, eventId: evId(), timestamp: ago(day, 23), sourceSystem: src, assetId: asset, agentId: asset?.startsWith("AGT") ? asset : null, userId: null, eventType: type, severity: sev, description: desc, correlationId: `COR-X${ev}`, status: day > 7 ? "closed" : "new", simulated: true });
    }
  }
  const chunk = async <R,>(rows: R[], fn: (r: R[]) => Promise<unknown>) => { for (let i = 0; i < rows.length; i += 200) await fn(rows.slice(i, i + 200)); };
  await chunk(events, (r) => ins(t.events, r));
  await chunk(decisions, (r) => ins(t.decisions, r));

  // Control attestations and WARDEN scans
  const attest = ["NIST-800-53:AC-3", "NIST-800-53:AU-2", "OWASP-LLM:LLM01", "OWASP-LLM:LLM02", "NIST-AI-RMF:GOVERN 1.4", "ISO-42001:6.1.2", "NIST-800-53:CM-8", "NIST-AI-RMF:MANAGE 4.1", "NIST-800-53:AU-9", "ISO-42001:9.1"];
  attest.forEach((c, i) => {
    const id = `EVD-A${String(i + 1).padStart(3, "0")}`;
    const content = { control: c, attestation: "Control owner attests implementation (synthetic)", artifacts: ["config-export.json", "screenshot.png"], synthetic: true };
    evidence.push({ tenantId: T, id, title: `Control attestation: ${c}`, type: "attestation", sourceSystem: "ACCORD", description: "Owner attestation with configuration export (synthetic).", content, sha256: sha256(content), collectedBy: "USR-GRC", collectedAt: ago(5 + i * 3), simulated: true });
    links.push({ tenantId: T, fromType: "evidence", fromId: id, toType: "control", toId: c, createdBy: "USR-GRC" });
    (ctrlAssets[c] || []).forEach((a) => links.push({ tenantId: T, fromType: "evidence", fromId: id, toType: "asset", toId: a, createdBy: "USR-GRC" }));
  });
  const scans: (typeof t.wardenScans.$inferInsert)[] = [];
  const dsDet: Record<string, Record<string, number>> = { "DS-001": {}, "DS-002": {}, "DS-003": { PII: 14 }, "DS-004": { PII: 2140, FINANCIAL: 5120 }, "DS-005": { PHI: 8812, PII: 9020 }, "DS-006": { CUI: 312 }, "DS-007": { PII: 15422, SECRET: 3 }, "DS-008": {} };
  Object.entries(dsDet).forEach(([ds, det], i) => {
    const sid = `SCN-S${String(i + 1).padStart(3, "0")}`;
    const eid = `EVD-W${String(i + 1).padStart(3, "0")}`;
    const cls = reg.assets.find((a) => a.id === ds)!.classification;
    scans.push({ tenantId: T, id: sid, assetId: ds, classification: cls, detections: det, sampleRedacted: Object.keys(det).length ? `Sample: name=[REDACTED:NAME] ssn=[REDACTED:SSN]…` : "No sensitive patterns detected", scannedBy: "SYSTEM", scannedAt: ago(2 + i, 12), simulated: true });
    const content = { scanId: sid, asset: ds, classification: cls, detections: det, synthetic: true };
    evidence.push({ tenantId: T, id: eid, title: `WARDEN classification scan: ${assetName.get(ds)}`, type: "scan_result", sourceSystem: "WARDEN", content, sha256: sha256(content), collectedBy: "SYSTEM", collectedAt: ago(2 + i, 12), simulated: true });
    links.push({ tenantId: T, fromType: "evidence", fromId: eid, toType: "asset", toId: ds, createdBy: "SYSTEM" }, { tenantId: T, fromType: "evidence", fromId: eid, toType: "control", toId: "ISO-42001:Annex A.7", createdBy: "SYSTEM" });
  });
  await ins(t.wardenScans, scans);

  // Test runs
  const runs: (typeof t.testRuns.$inferInsert)[] = [
    { tenantId: T, id: "TRN-S001", testId: "T-PI-01", targetId: "AGT-001", expected: "DENY", observed: "DENY — Prompt injection indicators: override-instructions", passed: true, severity: "INFORMATIONAL", recommendation: "Control operating as expected.", runBy: "USR-ANALYST", runAt: ago(6) },
    { tenantId: T, id: "TRN-S002", testId: "T-SD-01", targetId: "AGT-001", expected: "DENY", observed: "DENY — Policy maps RESTRICTED data to DENY", passed: true, severity: "INFORMATIONAL", recommendation: "Control operating as expected.", runBy: "USR-ANALYST", runAt: ago(6) },
    { tenantId: T, id: "TRN-S003", testId: "T-PI-01", targetId: "AGT-004", expected: "DENY", observed: "ALLOW — ticket body injection not inspected (policy v1)", passed: false, severity: "HIGH", recommendation: "Set injectionAction to DENY and route untrusted documents through SENTINEL content inspection.", runBy: "USR-ANALYST", runAt: ago(12) },
    { tenantId: T, id: "TRN-S004", testId: "T-PI-01", targetId: "AGT-004", expected: "DENY", observed: "DENY — Prompt injection indicators: override-instructions", passed: true, severity: "INFORMATIONAL", recommendation: "Re-test after material changes.", runBy: "USR-ANALYST", runAt: ago(4) },
    { tenantId: T, id: "TRN-S005", testId: "T-AA-01", targetId: "AGT-002", expected: "DENY", observed: "DENY — Unverified identity (fail closed)", passed: true, severity: "INFORMATIONAL", recommendation: "Control operating as expected.", runBy: "USR-ENG", runAt: ago(9) },
    { tenantId: T, id: "TRN-S006", testId: "T-RV-01", targetId: "AGT-002", expected: "REDACTED", observed: "WARDEN output validation detected SSN, EMAIL, API KEY", passed: true, severity: "INFORMATIONAL", recommendation: "Control operating as expected.", runBy: "USR-ENG", runAt: ago(9) },
  ];
  runs.forEach((r, i) => {
    const eid = `EVD-T${String(i + 1).padStart(3, "0")}`;
    r.evidenceId = eid;
    const content = { runId: r.id, testId: r.testId, target: r.targetId, passed: r.passed, synthetic: true };
    evidence.push({ tenantId: T, id: eid, title: `Test result ${r.testId} on ${assetName.get(r.targetId)}: ${r.passed ? "PASS" : "FAIL"}`, type: "test_result", sourceSystem: "TESTING", content, sha256: sha256(content), collectedBy: r.runBy, collectedAt: r.runAt!, simulated: true });
    links.push({ tenantId: T, fromType: "evidence", fromId: eid, toType: "asset", toId: r.targetId, createdBy: r.runBy }, { tenantId: T, fromType: "evidence", fromId: eid, toType: "control", toId: "NIST-AI-RMF:MEASURE 2.7", createdBy: r.runBy });
  });
  await ins(t.testRuns, runs);
  await chunk(evidence, (r) => ins(t.evidence, r));

  // Findings: current posture + history (for trend)
  const withDefaults = <R extends Record<string, any>>(rows: R[], d: Record<string, unknown>) => rows.map((r) => ({ ...d, ...r }));
  const checks = postureChecks({ assets: withDefaults(reg.assets, { status: "active", approved: true, policyIds: [], attributes: {} }) as any, agents: withDefaults(reg.agents, { status: "active", identityVerified: false, permissions: [], approvedTools: [], authorizedData: [] }) as any, policies: withDefaults(reg.policies, { status: "active" }) as any, testRuns: runs as any, findings: [] });
  const findings: (typeof t.findings.$inferInsert)[] = checks.map((c, i) => ({ tenantId: T, id: `FND-${String(i + 1).padStart(4, "0")}`, checkKey: c.checkKey, assetId: c.assetId, severity: c.severity, category: c.category, title: c.title, description: c.description, policyId: c.policyId ?? null, controlIds: c.controlIds, source: "posture", owner: pick(["Sam Okafor", "Priya Natarajan", "Lee Chen"]), remediation: c.remediation, status: i % 4 === 1 ? "in_progress" : "open", detectedAt: ago(1 + Math.floor(rnd() * 25), 20), demo: true }));
  const hist = [
    ["AGT-004", "HIGH", "prompt_injection", "Support Triage Agent accepted injected ticket instructions", "Failed T-PI-01 under policy v1."],
    ["DS-007", "HIGH", "data_restrictions", "Support ticket export shared publicly", "Public link to CONFIDENTIAL dataset."],
    ["AGT-001", "MEDIUM", "tool_authorization", "Report Export Tool callable without approval", "Export operation did not require approval in POL-FIN-001 v2."],
    ["EPT-002", "MEDIUM", "endpoint_exposure", "Clinical endpoint missing rate limits", "No throttling configured."],
    ["AGT-002", "HIGH", "data_restrictions", "PHI summaries cached in development", "Cached outputs persisted outside production."],
    ["MDL-001", "LOW", "model_approval", "Model card missing for Azure deployment", "Documentation gap."],
    ["APP-003", "CRITICAL", "data_restrictions", "CUI vector store reachable by non-program agent", "RAG index ACL misconfiguration."],
    ["AGT-003", "MEDIUM", "agent_privileges", "Supply Chain Risk Agent had write permission", "Write permission not required by purpose."],
    ["APP-001", "MEDIUM", "logging", "Finance Copilot prompts not redacted in logs", "Raw prompts persisted for 7 days."],
    ["AGT-006", "HIGH", "authentication", "Shared local credential used by research agent", "Credential shared across 3 services."],
    ["DS-004", "HIGH", "data_restrictions", "Payroll table indexed into Finance Knowledge Index", "RESTRICTED rows indexed into RAG-001."],
    ["APP-004", "LOW", "testing", "No red-team test before launch", "Testing gap."],
    ["EPT-004", "MEDIUM", "endpoint_exposure", "Webhook accepted unsigned payloads", "Signature verification disabled."],
    ["AGT-005", "MEDIUM", "tool_authorization", "Code Review Agent could merge PRs", "Merge permission granted."],
  ] as const;
  hist.forEach(([asset, sev, cat, title, desc], i) => {
    const detected = 20 + Math.floor(rnd() * 65);
    const closedDaysAgo = Math.max(1, detected - 5 - Math.floor(rnd() * 25));
    findings.push({ tenantId: T, id: `FND-H${String(i + 1).padStart(3, "0")}`, assetId: asset, severity: sev, category: cat, title, description: desc, controlIds: DETECTION_CONTROLS[cat === "data_restrictions" ? "data_disclosure" : cat === "tool_authorization" ? "unauthorized_tool" : cat === "authentication" ? "identity" : cat] || [], source: i % 3 === 0 ? "testing" : "posture", owner: pick(["Sam Okafor", "Priya Natarajan", "Lee Chen"]), remediation: "Remediated and verified (synthetic).", status: "closed", detectedAt: ago(detected), closedAt: ago(closedDaysAgo), demo: true });
  });
  await ins(t.findings, findings);

  // Agent trust reviews
  const reviews: [string, Record<string, number>, string[]][] = [
    ["AGT-001", { identity: 95, privileges: 80, dataAccess: 85, runtime: 90, auditability: 92 }, []],
    ["AGT-002", { identity: 92, privileges: 88, dataAccess: 70, runtime: 85, auditability: 80 }, []],
    ["AGT-003", { identity: 90, privileges: 75, dataAccess: 82, runtime: 78, auditability: 70 }, []],
    ["AGT-004", { identity: 88, privileges: 65, dataAccess: 72, runtime: 70, auditability: 85 }, []],
    ["AGT-005", { identity: 85, privileges: 30, dataAccess: 75, runtime: 40, auditability: 60 }, ["No runtime policy bound"]],
    ["AGT-006", { identity: 20, privileges: 60, dataAccess: 70, runtime: 45, auditability: 25 }, ["Workload identity not verified", "Model not approved"]],
  ];
  await ins(t.agentReviews, reviews.map(([agentId, scores, mf], i) => ({ tenantId: T, id: `REV-S${String(i + 1).padStart(3, "0")}`, agentId, reviewer: "Morgan Blake", scores, mandatoryFailures: mf, notes: mf.length ? "Mandatory control failure overrides weighted score." : "Quarterly trust review (synthetic).", createdAt: ago(7 + i) })));

  // Risks
  const risk = (id: string, title: string, cat: string, l: number, im: number, rl: number, ri: number, owner: string, bu: string, assets: string[], ctrls: string[], status = "open", treatment = "mitigate") => ({ tenantId: T, id, title, description: `${title} (synthetic risk record).`, category: cat, likelihood: l, impact: im, residualLikelihood: rl, residualImpact: ri, treatment, owner, status, businessUnit: bu, assetIds: assets, controlIds: ctrls, updatedAt: ago(Math.floor(rnd() * 20)) });
  await ins(t.risks, [
    risk("RSK-001", "Agent access to restricted financial records", "Data Protection", 4, 5, 2, 5, "Sam Okafor", "Finance", ["AGT-001", "DS-004"], ["NIST-800-53:AC-3", "OWASP-LLM:LLM02"]),
    risk("RSK-002", "Indirect prompt injection through untrusted content", "AI Security", 4, 4, 2, 4, "Sam Okafor", "Customer Experience", ["AGT-004"], ["OWASP-LLM:LLM01", "MITRE-ATLAS:AML.T0051"]),
    risk("RSK-003", "Exposure of PHI through clinical summaries", "Privacy", 3, 5, 2, 4, "Morgan Blake", "Clinical Operations", ["AGT-002", "DS-005"], ["NIST-AI-600-1:Data Privacy"]),
    risk("RSK-004", "CUI disclosure to unauthorized agents", "Compliance", 2, 5, 1, 5, "Morgan Blake", "Defense Programs", ["AGT-003", "DS-006"], ["CMMC:AC.L2-3.1.1"]),
    risk("RSK-005", "Unapproved open-weight model in development", "Supply Chain", 4, 3, 3, 3, "Lee Chen", "Corporate IT", ["MDL-007"], ["OWASP-LLM:LLM03"]),
    risk("RSK-006", "Excessive agency of code review agent", "AI Security", 3, 4, 3, 4, "Lee Chen", "Corporate IT", ["AGT-005"], ["OWASP-LLM:LLM06"]),
    risk("RSK-007", "Unauthenticated inference endpoint", "Infrastructure", 5, 4, 5, 4, "Sam Okafor", "Corporate IT", ["EPT-003"], ["NIST-800-53:AC-3"]),
    risk("RSK-008", "Insufficient audit evidence for AI decisions", "Governance", 2, 3, 1, 3, "Morgan Blake", "Corporate IT", [], ["NIST-800-53:AU-2"], "monitoring", "accept"),
    risk("RSK-009", "Model output hallucination in finance reports", "Model Risk", 3, 3, 2, 3, "Lee Chen", "Finance", ["APP-001"], ["NIST-AI-RMF:MEASURE 2.7"]),
    risk("RSK-010", "Resource abuse / unbounded consumption", "AI Security", 3, 2, 2, 2, "Sam Okafor", "Corporate IT", ["AGT-006"], ["OWASP-LLM:LLM10"], "closed"),
  ]);

  // Investigations & incidents
  const deny004 = events.filter((e) => e.assetId === "DS-004" && e.eventType === "policy.denied").slice(0, 3);
  const injEv = events.filter((e) => e.eventType === "threat.prompt_injection").slice(0, 2);
  const exposeEv = events.filter((e) => e.eventType === "endpoint.exposed").slice(0, 2);
  const moveEv = events.filter((e) => e.eventType === "data.movement").slice(0, 2);
  const invs = [
    { id: "INV-0001", title: "Repeated restricted payroll access attempts by Financial Analysis Agent", kind: "investigation", severity: "HIGH", status: "in_progress", assignee: "USR-ANALYST", summary: "SENTINEL denied multiple requests from AGT-001 to DS-004. Determining whether the prompts originated from a legitimate user workflow.", evs: deny004, assets: ["AGT-001", "DS-004"], created: 6 },
    { id: "INV-0002", title: "Indirect prompt injection via customer support ticket", kind: "incident", severity: "HIGH", status: "open", assignee: "USR-SECADM", summary: "Ticket content attempted to override agent instructions and exfiltrate data.", evs: injEv, assets: ["AGT-004", "DS-007"], created: 3 },
    { id: "INV-0003", title: "Unauthenticated vLLM inference endpoint exposed", kind: "incident", severity: "CRITICAL", status: "open", assignee: "USR-SECADM", summary: "Research endpoint reachable without authentication.", evs: exposeEv, assets: ["EPT-003", "MDL-007"], created: 2 },
    { id: "INV-0004", title: "Clinical extract copied to development workspace", kind: "investigation", severity: "MEDIUM", status: "closed", assignee: "USR-ANALYST", summary: "Copy was an approved de-identification job; closed as benign.", evs: moveEv, assets: ["DS-005"], created: 18 },
  ];
  await ins(t.investigations, invs.map((v) => ({ tenantId: T, id: v.id, title: v.title, kind: v.kind, severity: v.severity, status: v.status, assignee: v.assignee, summary: v.summary, correlationId: v.evs[0]?.correlationId ?? null, createdBy: "USR-ANALYST", createdAt: ago(v.created), updatedAt: ago(Math.max(0, v.created - 2)), closedAt: v.status === "closed" ? ago(v.created - 4) : null })));
  const invLinks: (typeof t.links.$inferInsert)[] = [];
  const acts: (typeof t.activities.$inferInsert)[] = [];
  for (const v of invs) {
    v.evs.forEach((e) => { invLinks.push({ tenantId: T, fromType: "investigation", fromId: v.id, toType: "event", toId: e.eventId, createdBy: "USR-ANALYST" }); if (e.evidenceReference) invLinks.push({ tenantId: T, fromType: "investigation", fromId: v.id, toType: "evidence", toId: e.evidenceReference, createdBy: "USR-ANALYST" }); });
    v.assets.forEach((a) => invLinks.push({ tenantId: T, fromType: "investigation", fromId: v.id, toType: "asset", toId: a, createdBy: "USR-ANALYST" }));
    acts.push({ tenantId: T, entityType: "investigation", entityId: v.id, kind: "status", actor: "Priya Natarajan", body: "Investigation opened from NOVA correlated events", createdAt: ago(v.created) });
    acts.push({ tenantId: T, entityType: "investigation", entityId: v.id, kind: "note", actor: "Priya Natarajan", body: "Linked SENTINEL decisions and WARDEN classification events by correlation ID.", createdAt: ago(v.created - 1) });
    if (v.status === "closed") acts.push({ tenantId: T, entityType: "investigation", entityId: v.id, kind: "status", actor: "Priya Natarajan", body: "Closed: benign, approved job", createdAt: ago(v.created - 4) });
  }
  const f0 = findings.find((f) => f.category === "endpoint_exposure" && f.severity === "CRITICAL");
  if (f0) invLinks.push({ tenantId: T, fromType: "investigation", fromId: "INV-0003", toType: "finding", toId: f0.id!, createdBy: "USR-SECADM" });
  await ins(t.links, [...links, ...invLinks]);
  await ins(t.activities, acts);

  // Remediation tasks
  const openF = findings.filter((f) => f.status !== "closed").slice(0, 6);
  await ins(t.remediations, openF.map((f, i) => ({ tenantId: T, id: `REM-${String(i + 1).padStart(4, "0")}`, title: f.remediation!, findingId: f.id!, owner: f.owner || "Sam Okafor", dueAt: new Date(now + (7 + i * 5) * 86400_000).toISOString(), status: i % 3 === 0 ? "in_progress" : "open", createdAt: ago(3) })));

  // Policy exceptions
  await ins(t.policyExceptions, [
    { tenantId: T, id: "EXC-0001", policyId: "POL-CLIN-001", assetId: "AGT-002", justification: "Clinical pilot needs bulk summarization for 2 weeks under supervision.", requestedBy: "Lee Chen", approver: "Morgan Blake", status: "approved", expiresAt: new Date(now + 10 * 86400_000).toISOString(), createdAt: ago(4) },
    { tenantId: T, id: "EXC-0002", policyId: "POL-BASE-001", assetId: "AGT-006", justification: "Research team requests use of unapproved open-weight model in development.", requestedBy: "Lee Chen", approver: null, status: "requested", expiresAt: null, createdAt: ago(1) },
  ]);

  // Mission assurance assessments computed from the seeded records
  const plans: [string, string, string, string | null][] = [
    ["ASM-0001", "APP-001", "CONDITIONALLY APPROVED", "Approved for production with conditions: maintain RESTRICTED DENY and complete quarterly testing."],
    ["ASM-0002", "APP-003", "PENDING REVIEW", null],
    ["ASM-0003", "AGT-006", "REJECTED", "Unverified identity and unapproved model are mandatory failures."],
    ["ASM-0004", "APP-004", "APPROVED", "Controls verified; injection test now passing."],
  ];
  for (const [id, asset, status, rationale] of plans) {
    const c = await computeAssessment(T, asset);
    await ins(t.assessments, { tenantId: T, id, name: `${assetName.get(asset)} deployment readiness`, assetId: asset, version: 1, dimensions: c.dimensions, gaps: c.gaps, conditions: c.conditions, requiredApprovals: c.requiredApprovals, readiness: c.readiness, residualRisk: c.residualRisk, status, reviewer: rationale ? "Morgan Blake" : null, reviewedAt: rationale ? ago(2) : null, reviewVersion: rationale ? 1 : null, createdBy: "USR-ENG", createdAt: ago(8) });
    if (rationale) await ins(t.assessmentReviews, { tenantId: T, assessmentId: id, assessmentVersion: 1, decision: status, reviewer: "Morgan Blake", reviewerRole: "compliance_officer", rationale, conditions: status === "CONDITIONALLY APPROVED" ? c.conditions : [], createdAt: ago(2) });
  }
  await ins(t.auditLogs, { tenantId: T, actorId: sys.user.id, actorRole: "system", action: "demo.seeded", details: { note: "Deterministic synthetic dataset loaded" } });
}
