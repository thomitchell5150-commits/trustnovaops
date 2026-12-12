// Role-based access control matrix shared by the API (authoritative enforcement) and the
// UI (only used to hide controls; the server always re-checks).
export const ROLES = ["administrator", "security_administrator", "analyst", "ai_engineer", "compliance_officer", "executive_viewer"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  administrator: "Administrator",
  security_administrator: "Security Administrator",
  analyst: "Security Analyst",
  ai_engineer: "AI Engineer",
  compliance_officer: "Compliance Officer",
  executive_viewer: "Executive Viewer",
};

export const PERMISSIONS = {
  "read": ["administrator", "security_administrator", "analyst", "ai_engineer", "compliance_officer", "executive_viewer"],
  "assets:write": ["administrator", "security_administrator", "ai_engineer"],
  "agents:write": ["administrator", "security_administrator", "ai_engineer"],
  "agents:review": ["administrator", "security_administrator", "compliance_officer"],
  "policies:write": ["administrator", "security_administrator"],
  "exceptions:request": ["administrator", "security_administrator", "ai_engineer", "compliance_officer"],
  "exceptions:decide": ["administrator", "security_administrator", "compliance_officer"],
  "gateway:evaluate": ["administrator", "security_administrator", "analyst", "ai_engineer"],
  "gateway:approve": ["administrator", "security_administrator"],
  "warden:scan": ["administrator", "security_administrator", "analyst"],
  "findings:write": ["administrator", "security_administrator", "analyst", "compliance_officer"],
  "posture:assess": ["administrator", "security_administrator", "analyst"],
  "tests:run": ["administrator", "security_administrator", "analyst", "ai_engineer"],
  "tests:real_target": ["administrator"],
  "events:triage": ["administrator", "security_administrator", "analyst"],
  "investigations:write": ["administrator", "security_administrator", "analyst"],
  "remediation:write": ["administrator", "security_administrator", "analyst", "ai_engineer", "compliance_officer"],
  "governance:write": ["administrator", "security_administrator", "compliance_officer"],
  "evidence:write": ["administrator", "security_administrator", "analyst", "compliance_officer"],
  "assurance:assess": ["administrator", "security_administrator", "compliance_officer", "ai_engineer"],
  "assurance:decide": ["administrator", "security_administrator", "compliance_officer"],
  "connectors:manage": ["administrator"],
  "users:manage": ["administrator"],
  "settings:write": ["administrator", "security_administrator"],
  "audit:read": ["administrator", "security_administrator", "compliance_officer"],
  "reports:export": ["administrator", "security_administrator", "analyst", "ai_engineer", "compliance_officer", "executive_viewer"],
  "demos:run": ["administrator", "security_administrator", "analyst", "ai_engineer", "compliance_officer"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: string | undefined | null, perm: Permission): boolean {
  if (!role) return false; // fail closed
  return (PERMISSIONS[perm] as readonly string[]).includes(role);
}

export const DEFAULT_TRUST_WEIGHTS = { identity: 20, privileges: 20, dataAccess: 20, runtime: 20, auditability: 20 };
export type TrustWeights = typeof DEFAULT_TRUST_WEIGHTS;
export const TRUST_DIMENSIONS = Object.keys(DEFAULT_TRUST_WEIGHTS) as (keyof TrustWeights)[];

export function computeTrust(scores: Partial<Record<keyof TrustWeights, number>> | null | undefined, weights: TrustWeights, mandatoryFailures: string[] = []) {
  if (!scores) return { raw: null as number | null, effective: null as number | null, overridden: false, band: "UNREVIEWED" };
  const total = TRUST_DIMENSIONS.reduce((s, d) => s + (weights[d] || 0), 0) || 1;
  const raw = Math.round(TRUST_DIMENSIONS.reduce((s, d) => s + (Number(scores[d]) || 0) * (weights[d] || 0), 0) / total);
  const overridden = mandatoryFailures.length > 0;
  const effective = overridden ? 0 : raw;
  const band = overridden ? "UNTRUSTED (MANDATORY FAILURE)" : raw >= 80 ? "TRUSTED" : raw >= 60 ? "CONDITIONAL" : "UNTRUSTED";
  return { raw, effective, overridden, band };
}
