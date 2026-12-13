// TrustNovaOps Secure AI Factory — persistent data model.
// Every domain table is scoped by tenant_id and keyed by (tenant_id, id) so that
// records from one tenant can never be addressed from another tenant's session.
import { pgTable, text, integer, boolean, timestamp, jsonb, primaryKey, index, serial } from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "string" });

export const tenants = pgTable("tenants", {
  id: text().primaryKey(),
  name: text().notNull(),
  demo: boolean().notNull().default(true),
  seededAt: ts("seeded_at"),
  createdAt: ts("created_at").defaultNow().notNull(),
});

export const tenantSettings = pgTable("tenant_settings", {
  tenantId: text("tenant_id").primaryKey(),
  trustWeights: jsonb("trust_weights").notNull(),
  frameworkScope: jsonb("framework_scope").notNull(),
  realTargetTestingEnabled: boolean("real_target_testing_enabled").notNull().default(false),
  demoMode: boolean("demo_mode").notNull().default(true),
  updatedAt: ts("updated_at").defaultNow().notNull(),
  updatedBy: text("updated_by"),
});

export const users = pgTable("users", {
  tenantId: text("tenant_id").notNull(),
  id: text().notNull(),
  email: text().notNull(),
  name: text().notNull(),
  role: text().notNull(),
  businessUnit: text("business_unit"),
  status: text().notNull().default("active"),
  authProvider: text("auth_provider").notNull().default("demo"),
  oidcSubject: text("oidc_subject"),
  lastLoginAt: ts("last_login_at"),
  createdAt: ts("created_at").defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] })]);

export const assets = pgTable("assets", {
  tenantId: text("tenant_id").notNull(),
  id: text().notNull(),
  name: text().notNull(),
  type: text().notNull(),
  provider: text().notNull(),
  platform: text().notNull(),
  version: text().notNull().default("1.0"),
  environment: text().notNull(),
  owner: text().notNull(),
  businessUnit: text("business_unit").notNull(),
  classification: text().notNull(),
  risk: text().notNull(),
  status: text().notNull().default("active"),
  approved: boolean().notNull().default(true),
  lastAssessmentAt: ts("last_assessment_at"),
  policyIds: jsonb("policy_ids").notNull().default([]),
  attributes: jsonb().notNull().default({}),
  source: text().notNull().default("manual"),
  demo: boolean().notNull().default(false),
  createdAt: ts("created_at").defaultNow().notNull(),
  updatedAt: ts("updated_at").defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] })]);

export const relationships = pgTable("relationships", {
  id: serial().primaryKey(),
  tenantId: text("tenant_id").notNull(),
  sourceId: text("source_id").notNull(),
  targetId: text("target_id").notNull(),
  kind: text().notNull(),
}, (t) => [index("relationships_tenant_idx").on(t.tenantId)]);

export const agents = pgTable("agents", {
  tenantId: text("tenant_id").notNull(),
  id: text().notNull(),
  name: text().notNull(),
  owner: text().notNull(),
  purpose: text().notNull(),
  applicationId: text("application_id"),
  modelId: text("model_id"),
  identity: text().notNull(),
  identityVerified: boolean("identity_verified").notNull().default(false),
  permissions: jsonb().notNull().default([]),
  approvedTools: jsonb("approved_tools").notNull().default([]),
  authorizedData: jsonb("authorized_data").notNull().default([]),
  policyId: text("policy_id"),
  environment: text().notNull(),
  businessUnit: text("business_unit").notNull(),
  risk: text().notNull(),
  status: text().notNull().default("active"),
  demo: boolean().notNull().default(false),
  createdAt: ts("created_at").defaultNow().notNull(),
  updatedAt: ts("updated_at").defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] })]);

export const agentReviews = pgTable("agent_reviews", {
  tenantId: text("tenant_id").notNull(),
  id: text().notNull(),
  agentId: text("agent_id").notNull(),
  reviewer: text().notNull(),
  scores: jsonb().notNull(),
  mandatoryFailures: jsonb("mandatory_failures").notNull().default([]),
  notes: text().notNull().default(""),
  createdAt: ts("created_at").defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] })]);

export const policies = pgTable("policies", {
  tenantId: text("tenant_id").notNull(),
  id: text().notNull(),
  name: text().notNull(),
  description: text().notNull().default(""),
  owner: text().notNull(),
  status: text().notNull().default("active"),
  version: integer().notNull().default(1),
  rules: jsonb().notNull(),
  controlIds: jsonb("control_ids").notNull().default([]),
  updatedAt: ts("updated_at").defaultNow().notNull(),
  updatedBy: text("updated_by"),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] })]);

export const policyVersions = pgTable("policy_versions", {
  id: serial().primaryKey(),
  tenantId: text("tenant_id").notNull(),
  policyId: text("policy_id").notNull(),
  version: integer().notNull(),
  rules: jsonb().notNull(),
  changeNote: text("change_note").notNull().default(""),
  createdBy: text("created_by").notNull(),
  createdAt: ts("created_at").defaultNow().notNull(),
});

export const policyExceptions = pgTable("policy_exceptions", {
  tenantId: text("tenant_id").notNull(),
  id: text().notNull(),
  policyId: text("policy_id").notNull(),
  assetId: text("asset_id").notNull(),
  justification: text().notNull(),
  requestedBy: text("requested_by").notNull(),
  approver: text(),
  status: text().notNull().default("requested"),
  expiresAt: ts("expires_at"),
  createdAt: ts("created_at").defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] })]);

export const decisions = pgTable("decisions", {
  tenantId: text("tenant_id").notNull(),
  id: text().notNull(),
  correlationId: text("correlation_id").notNull(),
  userId: text("user_id"),
  agentId: text("agent_id"),
  applicationId: text("application_id"),
  modelId: text("model_id"),
  dataSourceId: text("data_source_id"),
  operation: text().notNull(),
  tool: text(),
  requestRedacted: text("request_redacted").notNull(),
  classification: text(),
  policyId: text("policy_id"),
  policyVersion: integer("policy_version"),
  decision: text().notNull(),
  reasons: jsonb().notNull().default([]),
  steps: jsonb().notNull().default([]),
  detections: jsonb().notNull().default([]),
  advisory: jsonb(),
  executed: boolean().notNull().default(false),
  executionResult: text("execution_result"),
  approvalStatus: text("approval_status"),
  approvedBy: text("approved_by"),
  eventId: text("event_id"),
  evidenceId: text("evidence_id"),
  simulated: boolean().notNull().default(true),
  createdAt: ts("created_at").defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] }), index("decisions_tenant_created_idx").on(t.tenantId, t.createdAt)]);

// Append-only: a database trigger rejects DELETE and any UPDATE other than status.
export const events = pgTable("events", {
  tenantId: text("tenant_id").notNull(),
  eventId: text("event_id").notNull(),
  timestamp: ts("timestamp").notNull(),
  sourceSystem: text("source_system").notNull(),
  assetId: text("asset_id"),
  agentId: text("agent_id"),
  userId: text("user_id"),
  eventType: text("event_type").notNull(),
  severity: text().notNull(),
  policyId: text("policy_id"),
  policyVersion: integer("policy_version"),
  decision: text(),
  description: text().notNull(),
  evidenceReference: text("evidence_reference"),
  correlationId: text("correlation_id").notNull(),
  status: text().notNull().default("new"),
  simulated: boolean().notNull().default(true),
}, (t) => [primaryKey({ columns: [t.tenantId, t.eventId] }), index("events_tenant_ts_idx").on(t.tenantId, t.timestamp)]);

export const findings = pgTable("findings", {
  tenantId: text("tenant_id").notNull(),
  id: text().notNull(),
  checkKey: text("check_key"),
  assetId: text("asset_id"),
  severity: text().notNull(),
  category: text().notNull(),
  title: text().notNull(),
  description: text().notNull(),
  policyId: text("policy_id"),
  controlIds: jsonb("control_ids").notNull().default([]),
  source: text().notNull(),
  owner: text(),
  remediation: text().notNull().default(""),
  status: text().notNull().default("open"),
  detectedAt: ts("detected_at").notNull(),
  closedAt: ts("closed_at"),
  correlationId: text("correlation_id"),
  demo: boolean().notNull().default(false),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] })]);

export const investigations = pgTable("investigations", {
  tenantId: text("tenant_id").notNull(),
  id: text().notNull(),
  title: text().notNull(),
  kind: text().notNull().default("investigation"),
  severity: text().notNull(),
  status: text().notNull().default("open"),
  assignee: text(),
  summary: text().notNull().default(""),
  correlationId: text("correlation_id"),
  createdBy: text("created_by").notNull(),
  createdAt: ts("created_at").defaultNow().notNull(),
  updatedAt: ts("updated_at").defaultNow().notNull(),
  closedAt: ts("closed_at"),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] })]);

// Generic link table: investigation/finding/control/evidence -> any entity.
export const links = pgTable("links", {
  id: serial().primaryKey(),
  tenantId: text("tenant_id").notNull(),
  fromType: text("from_type").notNull(),
  fromId: text("from_id").notNull(),
  toType: text("to_type").notNull(),
  toId: text("to_id").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: ts("created_at").defaultNow().notNull(),
}, (t) => [index("links_from_idx").on(t.tenantId, t.fromType, t.fromId), index("links_to_idx").on(t.tenantId, t.toType, t.toId)]);

// Notes and timeline entries for findings, investigations, remediation, etc.
export const activities = pgTable("activities", {
  id: serial().primaryKey(),
  tenantId: text("tenant_id").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  kind: text().notNull(),
  actor: text().notNull(),
  body: text().notNull(),
  createdAt: ts("created_at").defaultNow().notNull(),
}, (t) => [index("activities_entity_idx").on(t.tenantId, t.entityType, t.entityId)]);

// Append-only evidence repository.
export const evidence = pgTable("evidence", {
  tenantId: text("tenant_id").notNull(),
  id: text().notNull(),
  title: text().notNull(),
  type: text().notNull(),
  sourceSystem: text("source_system").notNull(),
  description: text().notNull().default(""),
  content: jsonb().notNull().default({}),
  sha256: text().notNull(),
  correlationId: text("correlation_id"),
  collectedBy: text("collected_by").notNull(),
  collectedAt: ts("collected_at").defaultNow().notNull(),
  simulated: boolean().notNull().default(true),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] })]);

export const controls = pgTable("controls", {
  tenantId: text("tenant_id").notNull(),
  id: text().notNull(),
  framework: text().notNull(),
  ref: text().notNull(),
  title: text().notNull(),
  description: text().notNull().default(""),
  owner: text(),
  status: text().notNull().default("not_assessed"),
  mappingStatus: text("mapping_status").notNull().default("NOT ASSESSED"),
  applicable: boolean().notNull().default(true),
  assetIds: jsonb("asset_ids").notNull().default([]),
  lastAssessedAt: ts("last_assessed_at"),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] })]);

export const risks = pgTable("risks", {
  tenantId: text("tenant_id").notNull(),
  id: text().notNull(),
  title: text().notNull(),
  description: text().notNull().default(""),
  category: text().notNull(),
  likelihood: integer().notNull(),
  impact: integer().notNull(),
  residualLikelihood: integer("residual_likelihood").notNull(),
  residualImpact: integer("residual_impact").notNull(),
  treatment: text().notNull().default("mitigate"),
  owner: text().notNull(),
  status: text().notNull().default("open"),
  businessUnit: text("business_unit").notNull(),
  assetIds: jsonb("asset_ids").notNull().default([]),
  controlIds: jsonb("control_ids").notNull().default([]),
  updatedAt: ts("updated_at").defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] })]);

export const remediations = pgTable("remediations", {
  tenantId: text("tenant_id").notNull(),
  id: text().notNull(),
  title: text().notNull(),
  findingId: text("finding_id"),
  investigationId: text("investigation_id"),
  owner: text().notNull(),
  dueAt: ts("due_at"),
  status: text().notNull().default("open"),
  createdAt: ts("created_at").defaultNow().notNull(),
  updatedAt: ts("updated_at").defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] })]);

export const wardenScans = pgTable("warden_scans", {
  tenantId: text("tenant_id").notNull(),
  id: text().notNull(),
  assetId: text("asset_id").notNull(),
  classification: text().notNull(),
  detections: jsonb().notNull().default({}),
  sampleRedacted: text("sample_redacted").notNull().default(""),
  eventId: text("event_id"),
  scannedBy: text("scanned_by").notNull(),
  scannedAt: ts("scanned_at").defaultNow().notNull(),
  simulated: boolean().notNull().default(true),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] })]);

export const testRuns = pgTable("test_runs", {
  tenantId: text("tenant_id").notNull(),
  id: text().notNull(),
  testId: text("test_id").notNull(),
  targetId: text("target_id").notNull(),
  targetKind: text("target_kind").notNull().default("synthetic"),
  expected: text().notNull(),
  observed: text().notNull(),
  passed: boolean().notNull(),
  severity: text().notNull(),
  recommendation: text().notNull(),
  evidenceId: text("evidence_id"),
  findingId: text("finding_id"),
  decisionId: text("decision_id"),
  runBy: text("run_by").notNull(),
  runAt: ts("run_at").defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] })]);

export const assessments = pgTable("assessments", {
  tenantId: text("tenant_id").notNull(),
  id: text().notNull(),
  name: text().notNull(),
  assetId: text("asset_id").notNull(),
  version: integer().notNull().default(1),
  dimensions: jsonb().notNull(),
  gaps: jsonb().notNull().default([]),
  conditions: jsonb().notNull().default([]),
  requiredApprovals: jsonb("required_approvals").notNull().default([]),
  readiness: integer().notNull(),
  residualRisk: text("residual_risk").notNull(),
  status: text().notNull().default("PENDING REVIEW"),
  reviewer: text(),
  reviewedAt: ts("reviewed_at"),
  reviewVersion: integer("review_version"),
  evidenceIds: jsonb("evidence_ids").notNull().default([]),
  createdBy: text("created_by").notNull(),
  createdAt: ts("created_at").defaultNow().notNull(),
  updatedAt: ts("updated_at").defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] })]);

export const assessmentReviews = pgTable("assessment_reviews", {
  id: serial().primaryKey(),
  tenantId: text("tenant_id").notNull(),
  assessmentId: text("assessment_id").notNull(),
  assessmentVersion: integer("assessment_version").notNull(),
  decision: text().notNull(),
  reviewer: text().notNull(),
  reviewerRole: text("reviewer_role").notNull(),
  rationale: text().notNull(),
  conditions: jsonb().notNull().default([]),
  evidenceId: text("evidence_id"),
  createdAt: ts("created_at").defaultNow().notNull(),
});

export const connectors = pgTable("connectors", {
  tenantId: text("tenant_id").notNull(),
  id: text().notNull(),
  status: text().notNull().default("NOT CONFIGURED"),
  lastSyncAt: ts("last_sync_at"),
  lastCheckAt: ts("last_check_at"),
  lastError: text("last_error"),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] })]);

export const reports = pgTable("reports", {
  tenantId: text("tenant_id").notNull(),
  id: text().notNull(),
  type: text().notNull(),
  scope: jsonb().notNull().default({}),
  generatedBy: text("generated_by").notNull(),
  sha256: text().notNull(),
  demo: boolean().notNull().default(true),
  generatedAt: ts("generated_at").defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.id] })]);

// Append-only audit trail (DELETE/UPDATE rejected by trigger).
export const auditLogs = pgTable("audit_logs", {
  id: serial().primaryKey(),
  tenantId: text("tenant_id").notNull(),
  actorId: text("actor_id").notNull(),
  actorRole: text("actor_role").notNull(),
  action: text().notNull(),
  entityType: text("entity_type"),
  entityId: text("entity_id"),
  outcome: text().notNull().default("success"),
  details: jsonb().notNull().default({}),
  ip: text(),
  createdAt: ts("created_at").defaultNow().notNull(),
}, (t) => [index("audit_tenant_idx").on(t.tenantId, t.createdAt)]);

export const rateLimits = pgTable("rate_limits", {
  key: text().primaryKey(),
  windowStart: ts("window_start").notNull(),
  count: integer().notNull(),
});

export const oidcStates = pgTable("oidc_states", {
  state: text().primaryKey(),
  codeVerifier: text("code_verifier").notNull(),
  nonce: text().notNull(),
  createdAt: ts("created_at").defaultNow().notNull(),
});

// Server-only secrets generated at runtime when an environment variable is not configured
// (e.g. the session signing key). Never returned by any API.
export const appSecrets = pgTable("app_secrets", {
  key: text().primaryKey(),
  value: text().notNull(),
  createdAt: ts("created_at").defaultNow().notNull(),
});
