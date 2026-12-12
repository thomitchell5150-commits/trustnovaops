export const fmtDate = (s?: string | null) => (s ? new Date(s.replace(" ", "T")).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "—");
export const fmtDateTime = (s?: string | null) => (s ? new Date(s.replace(" ", "T")).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
export const fmtAgo = (s?: string | null) => {
  if (!s) return "—";
  const d = (Date.now() - new Date(s.replace(" ", "T")).getTime()) / 1000;
  if (d < 60) return "just now";
  if (d < 3600) return `${Math.floor(d / 60)}m ago`;
  if (d < 86400) return `${Math.floor(d / 3600)}h ago`;
  return `${Math.floor(d / 86400)}d ago`;
};
export const titleCase = (s?: string | null) => (s || "").replace(/[_.]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
export const TYPE_LABEL: Record<string, string> = { model: "Model", application: "Application", agent: "Agent", rag_pipeline: "RAG Pipeline", endpoint: "Endpoint", tool: "Tool", data_source: "Data Source", service_account: "Service Account" };
export const ROLE_LABEL: Record<string, string> = { administrator: "Administrator", security_administrator: "Security Administrator", analyst: "Security Analyst", ai_engineer: "AI Engineer", compliance_officer: "Compliance Officer", executive_viewer: "Executive Viewer" };
