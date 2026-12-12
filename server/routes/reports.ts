import { z } from "zod";
import { and, eq, desc } from "drizzle-orm";
import { db, t } from "../../db/index.js";
import { route } from "../router.js";
import { HttpError } from "../http.js";
import { requirePerm, type Ctx } from "../auth.js";
import { audit } from "../audit.js";
import { loadCore, agentTrust } from "../data.js";
import { postureScores } from "../posture.js";
import { FRAMEWORKS } from "../../shared/catalog.js";
import { newId, sha256, SEVERITIES, arr } from "../util.js";

export const REPORT_TYPES = ["executive", "assets", "agent-trust", "posture", "incidents", "governance", "evidence"] as const;
const TITLES: Record<string, string> = { executive: "Executive AI Security Summary", assets: "AI Asset Inventory Report", "agent-trust": "Agent Trust Report", posture: "AI Security Posture Report", incidents: "Incident & Investigation Report", governance: "Governance & Compliance Report", evidence: "Evidence Register Report" };
const sevSort = (a: { severity: string }, b: { severity: string }) => SEVERITIES.indexOf(a.severity as any) - SEVERITIES.indexOf(b.severity as any);
const d = (s?: string | null) => (s ? s.slice(0, 10) : "—");

export async function buildReport(ctx: Ctx, type: string, opts: { frameworks?: string[] } = {}) {
  if (!REPORT_TYPES.includes(type as any)) throw new HttpError(404, "Unknown report type");
  const core = await loadCore(ctx.tenantId, 30);
  const { trustOf } = await agentTrust(ctx.tenantId);
  const posture = postureScores(core.assets, core.findings, core.relationships);
  const names = new Map(core.assets.map((a) => [a.id, a.name]));
  const open = core.findings.filter((f) => f.status !== "closed").sort(sevSort);
  const applicable = core.controls.filter((c) => c.applicable && (!opts.frameworks?.length || opts.frameworks.includes(c.framework)));
  const evidenced = new Set(core.evidenceLinks.filter((l) => l.toType === "control").map((l) => l.toId));
  const evidenceRows = await db.select().from(t.evidence).where(eq(t.evidence.tenantId, ctx.tenantId)).orderBy(desc(t.evidence.collectedAt));
  const findingsList = open.slice(0, 15).map((f) => ({ id: f.id, severity: f.severity, title: f.title, asset: f.assetId ? names.get(f.assetId) || f.assetId : "—", status: f.status }));
  const recs = [...new Set(open.slice(0, 8).map((f) => f.remediation).filter(Boolean))];
  const base = {
    id: newId("RPT"), type, title: TITLES[type], generatedAt: new Date().toISOString(), generatedBy: ctx.user.name, tenant: ctx.tenantName, demo: true,
    scope: { tenant: ctx.tenantName, period: "Last 30 days", frameworks: opts.frameworks?.length ? opts.frameworks : "All applicable" },
    disclaimer: "DEMO REPORT — generated from synthetic data and simulated detections. Evidence supports but does not by itself prove compliance. No certification is implied.",
    findings: findingsList, recommendations: recs,
    references: ["NIST AI RMF 1.0", "NIST AI 600-1", "OWASP Top 10 for LLM Applications 2025", "MITRE ATLAS", "NIST SP 800-53 Rev. 5", "ISO/IEC 42001:2023"],
  };
  const blocked = core.events.filter((e) => e.eventType === "policy.denied").length;
  let summary: { label: string; value: string | number }[] = [];
  let tables: { title: string; columns: string[]; rows: (string | number)[][] }[] = [];
  switch (type) {
    case "executive":
      summary = [
        { label: "Posture score", value: posture.overall }, { label: "Active AI assets", value: core.assets.filter((a) => a.status === "active").length },
        { label: "Active agents", value: core.agents.filter((g) => g.status === "active").length }, { label: "Open critical / high findings", value: `${open.filter((f) => f.severity === "CRITICAL").length} / ${open.filter((f) => f.severity === "HIGH").length}` },
        { label: "Blocked actions (30d)", value: blocked }, { label: "Open investigations", value: core.investigations.filter((i) => i.status !== "closed").length },
        { label: "Controls with evidence", value: `${applicable.filter((c) => evidenced.has(c.id)).length}/${applicable.length}` },
      ];
      tables = [{ title: "Posture by business unit", columns: ["Business unit", "Score", "Assets"], rows: posture.byBusinessUnit.map((b) => [b.name, b.score, b.assets]) }];
      break;
    case "assets":
      summary = [{ label: "Total assets", value: core.assets.length }, ...["model", "application", "agent", "rag_pipeline", "endpoint", "tool", "data_source", "service_account"].map((ty) => ({ label: ty, value: core.assets.filter((a) => a.type === ty).length }))];
      tables = [{ title: "Inventory", columns: ["ID", "Name", "Type", "Provider", "Environment", "Classification", "Risk", "Status", "Owner"], rows: core.assets.map((a) => [a.id, a.name, a.type, a.provider, a.environment, a.classification, a.risk, a.status, a.owner]) }];
      break;
    case "agent-trust":
      tables = [{ title: "Agent trust", columns: ["ID", "Agent", "Trust", "Band", "Identity verified", "Policy", "Mandatory failures"], rows: core.agents.map((g) => { const tr = trustOf(g.id); return [g.id, g.name, tr.effective ?? "—", tr.band, g.identityVerified ? "yes" : "no", g.policyId || "NONE", arr(tr.review?.mandatoryFailures).join("; ") || "—"]; }) }];
      summary = [{ label: "Agents", value: core.agents.length }, { label: "Untrusted", value: core.agents.filter((g) => (trustOf(g.id).effective ?? 0) < 60).length }];
      break;
    case "posture":
      summary = [{ label: "Overall posture", value: posture.overall }, ...SEVERITIES.map((s) => ({ label: `Open ${s}`, value: open.filter((f) => f.severity === s).length }))];
      tables = [
        { title: "Scores by application", columns: ["Application", "Score"], rows: posture.byApplication.map((x) => [x.name, x.score]) },
        { title: "Scores by environment", columns: ["Environment", "Score", "Assets"], rows: posture.byEnvironment.map((x) => [x.name, x.score, x.assets]) },
        { title: "Open findings", columns: ["ID", "Severity", "Category", "Title", "Owner", "Status"], rows: open.map((f) => [f.id, f.severity, f.category, f.title, f.owner || "—", f.status]) },
      ];
      break;
    case "incidents":
      summary = [{ label: "Investigations", value: core.investigations.length }, { label: "Open", value: core.investigations.filter((i) => i.status !== "closed").length }, { label: "Incidents", value: core.investigations.filter((i) => i.kind === "incident").length }, { label: "High+ events (30d)", value: core.events.filter((e) => ["CRITICAL", "HIGH"].includes(e.severity)).length }];
      tables = [{ title: "Investigations", columns: ["ID", "Kind", "Severity", "Status", "Title", "Opened", "Closed"], rows: core.investigations.map((i) => [i.id, i.kind, i.severity, i.status, i.title, d(i.createdAt), d(i.closedAt)]) }];
      break;
    case "governance": {
      const fws = FRAMEWORKS.filter((f) => applicable.some((c) => c.framework === f.key));
      summary = [{ label: "Applicable controls", value: applicable.length }, { label: "Implemented", value: applicable.filter((c) => c.status === "implemented").length }, { label: "Evidence-linked", value: applicable.filter((c) => evidenced.has(c.id)).length }, { label: "VERIFIED mappings", value: applicable.filter((c) => c.mappingStatus === "VERIFIED").length }];
      tables = [
        { title: "Framework coverage", columns: ["Framework", "Controls", "Implemented %", "Evidence-linked %"], rows: fws.map((f) => { const cs = applicable.filter((c) => c.framework === f.key); return [f.name, cs.length, Math.round((cs.filter((c) => c.status === "implemented").length / cs.length) * 100), Math.round((cs.filter((c) => evidenced.has(c.id)).length / cs.length) * 100)]; }) },
        { title: "Controls", columns: ["Control", "Title", "Status", "Mapping", "Evidence refs", "Owner"], rows: applicable.map((c) => [c.id, c.title, c.status, c.mappingStatus, core.evidenceLinks.filter((l) => l.toType === "control" && l.toId === c.id).map((l) => l.fromId).slice(0, 4).join(", ") || "NONE", c.owner || "—"]) },
      ];
      break;
    }
    case "evidence":
      summary = [{ label: "Evidence records", value: evidenceRows.length }, { label: "Simulated", value: evidenceRows.filter((e) => e.simulated).length }];
      tables = [{ title: "Evidence register", columns: ["ID", "Title", "Type", "Source", "Collected", "SHA-256 (prefix)"], rows: evidenceRows.slice(0, 300).map((e) => [e.id, e.title, e.type, e.sourceSystem, d(e.collectedAt), e.sha256.slice(0, 16)]) }];
      break;
  }
  const report = { ...base, summary, tables };
  const hash = sha256(report);
  await db.insert(t.reports).values({ tenantId: ctx.tenantId, id: report.id, type, scope: report.scope, generatedBy: ctx.user.id, sha256: hash, demo: true });
  await audit(ctx, "report.generate", "report", report.id, { type });
  return { ...report, sha256: hash };
}

route("GET", "/reports", async ({ ctx }) => ({ types: REPORT_TYPES.map((k) => ({ id: k, title: TITLES[k] })), history: await db.select().from(t.reports).where(eq(t.reports.tenantId, ctx.tenantId)).orderBy(desc(t.reports.generatedAt)).limit(50) }));
route("GET", "/reports/:type", async ({ ctx, params, url }) => {
  await requirePerm(ctx, "reports:export");
  const frameworks = url.searchParams.get("frameworks")?.split(",").filter(Boolean);
  return buildReport(ctx, params.type, { frameworks });
}, { limit: 30 });
void and; void z;
