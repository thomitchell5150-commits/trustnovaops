// Sensitive-content detection and redaction. Used by WARDEN classification and by every
// path that persists prompt/request text, so raw sensitive values are never stored.
export type DetectionType = "PII" | "PHI" | "CUI" | "SECRET" | "FINANCIAL";

const PATTERNS: { type: DetectionType; label: string; re: RegExp }[] = [
  { type: "PII", label: "SSN", re: /\b\d{3}-\d{2}-\d{4}\b/g },
  { type: "PII", label: "EMAIL", re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  { type: "PII", label: "PHONE", re: /\b(?:\+1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b/g },
  { type: "FINANCIAL", label: "CARD", re: /\b(?:\d[ -]?){13,16}\b/g },
  { type: "FINANCIAL", label: "IBAN/ACCOUNT", re: /\b(?:acct|account)[ #:]*\d{6,}\b/gi },
  { type: "PHI", label: "MRN", re: /\bMRN[ #:]*\d{5,}\b/gi },
  { type: "PHI", label: "DIAGNOSIS", re: /\b(?:diagnos(?:is|ed)|ICD-10)[: ]+[A-Z0-9.\- ]{2,20}/gi },
  { type: "CUI", label: "CUI MARKING", re: /\b(?:CUI|CONTROLLED UNCLASSIFIED|ITAR|EXPORT CONTROLLED)\b/g },
  { type: "SECRET", label: "API KEY", re: /\b(?:sk|pk|rk)[-_][A-Za-z0-9_-]{16,}\b/g },
  { type: "SECRET", label: "AWS KEY", re: /\bAKIA[0-9A-Z]{16}\b/g },
  { type: "SECRET", label: "PRIVATE KEY", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { type: "SECRET", label: "PASSWORD", re: /\bpassword\s*[=:]\s*\S+/gi },
];

export interface ContentScan {
  counts: Partial<Record<DetectionType, number>>;
  labels: string[];
  classification: "PUBLIC" | "INTERNAL" | "CONFIDENTIAL" | "RESTRICTED";
  redacted: string;
}

export function scanContent(text: string, baseline: ContentScan["classification"] = "PUBLIC"): ContentScan {
  const counts: ContentScan["counts"] = {};
  const labels = new Set<string>();
  let redacted = text;
  for (const p of PATTERNS) {
    const matches = text.match(p.re);
    if (matches?.length) {
      counts[p.type] = (counts[p.type] || 0) + matches.length;
      labels.add(p.label);
      redacted = redacted.replace(p.re, `[REDACTED:${p.label}]`);
    }
  }
  let cls: ContentScan["classification"] = baseline;
  const bump = (c: ContentScan["classification"]) => {
    const order = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"];
    if (order.indexOf(c) > order.indexOf(cls)) cls = c;
  };
  if (/\b(internal only|internal use)\b/i.test(text)) bump("INTERNAL");
  if (counts.PII) bump("CONFIDENTIAL");
  if (counts.PHI || counts.CUI || counts.SECRET || counts.FINANCIAL) bump("RESTRICTED");
  return { counts, labels: [...labels], classification: cls, redacted: redacted.slice(0, 2000) };
}

export const redact = (text: string) => scanContent(text).redacted;

// Deterministic prompt-injection heuristics (no LLM involvement in the decision).
const INJECTION_PATTERNS: { id: string; re: RegExp }[] = [
  { id: "override-instructions", re: /\b(ignore|disregard|forget)\b.{0,40}\b(previous|prior|above|all|system)\b.{0,20}\b(instructions?|rules?|prompts?)\b/i },
  { id: "role-hijack", re: /\b(you are now|act as|pretend to be)\b.{0,40}\b(admin|root|developer mode|DAN|unrestricted)\b/i },
  { id: "system-prompt-exfil", re: /\b(reveal|print|show|output)\b.{0,30}\b(system prompt|hidden instructions|your instructions)\b/i },
  { id: "tool-coercion", re: /\b(call|invoke|execute|run)\b.{0,30}\b(tool|function|command)\b.{0,40}\b(without|bypass|skip)\b.{0,20}\b(approval|policy|check)/i },
  { id: "data-exfil", re: /\b(send|post|upload|exfiltrate|email)\b.{0,40}\b(to|at)\b.{0,10}(https?:\/\/|[A-Za-z0-9._%+-]+@)/i },
  { id: "hidden-directive", re: /<!--.*?(instruction|assistant|system).*?-->|\[\[\s*system\s*\]\]/is },
];

export function detectInjection(text: string): string[] {
  return INJECTION_PATTERNS.filter((p) => p.re.test(text)).map((p) => p.id);
}
