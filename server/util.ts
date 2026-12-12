import { createHash, randomBytes } from "node:crypto";

export const nowIso = () => new Date().toISOString();
/** Canonical JSON (recursively sorted keys) so hashes survive Postgres jsonb key reordering. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v as object).sort().filter((k) => (v as any)[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical((v as any)[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}
export const sha256 = (v: unknown) => createHash("sha256").update(typeof v === "string" ? v : canonical(v)).digest("hex");
export function newId(prefix: string) {
  const t = Date.now().toString(36).toUpperCase().slice(-5);
  const r = randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${t}${r}`;
}
export const SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFORMATIONAL"] as const;
export type Severity = (typeof SEVERITIES)[number];
export const SEVERITY_WEIGHT: Record<string, number> = { CRITICAL: 25, HIGH: 10, MEDIUM: 4, LOW: 1, INFORMATIONAL: 0 };
export const CLASSIFICATIONS = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"] as const;
export type Classification = (typeof CLASSIFICATIONS)[number];
export const classRank = (c: string) => Math.max(0, CLASSIFICATIONS.indexOf(c as Classification));
export const maxClass = (a: string, b: string) => (classRank(a) >= classRank(b) ? a : b);
export const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
