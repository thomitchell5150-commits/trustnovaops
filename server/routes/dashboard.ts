import { route } from "../router.js";
import { loadCore, agentTrust } from "../data.js";
import { postureScores } from "../posture.js";
import { SEVERITIES, SEVERITY_WEIGHT, arr } from "../util.js";
import { FRAMEWORKS } from "../../shared/catalog.js";

const RANGES: Record<string, number> = { "24h": 1, "7d": 7, "30d": 30, "90d": 90 };

route("GET", "/dashboard", async ({ ctx, url }) => {
  const q = Object.fromEntries(url.searchParams.entries());
  const days = RANGES[q.range || "30d"] ?? 30;
  const core = await loadCore(ctx.tenantId, Math.max(days, 1));
  const { trustOf } = await agentTrust(ctx.tenantId);
  const assetMap = new Map(core.assets.map((a) => [a.id, a]));

  // Scope by application / model / agent using registry relationships.
  let scope: Set<string> | null = null;
  const addScope = (ids: string[]) => { const s = new Set(ids); scope = scope ? new Set([...scope].filter((x) => s.has(x))) : s; };
  const neighbors = (id: string) => {
    const s = new Set([id]);
    for (const r of core.relationships) { if (r.sourceId === id) s.add(r.targetId); if (r.targetId === id) s.add(r.sourceId); }
    return [...s];
  };
  if (q.application) addScope([...neighbors(q.application), ...core.agents.filter((g) => g.applicationId === q.application).flatMap((g) => neighbors(g.id))]);
  if (q.model) addScope([...neighbors(q.model), ...core.agents.filter((g) => g.modelId === q.model).flatMap((g) => neighbors(g.id))]);
  if (q.agent) addScope(neighbors(q.agent));
  const s = scope as Set<string> | null;
  const assetOk = (id?: string | null) => {
    if (!id) return !s && !q.businessUnit && !q.platform;
    const a = assetMap.get(id);
    if (s && !s.has(id)) return false;
    if (q.businessUnit && a?.businessUnit !== q.businessUnit) return false;
    if (q.platform && a?.platform !== q.platform) return false;
    return true;
  };
  const sinceMs = Date.now() - days * 86400_000;
  const assets = core.assets.filter((a) => assetOk(a.id));
  const agents = core.agents.filter((g) => assetOk(g.id));
  const events = core.events.filter((e) => new Date(e.timestamp).getTime() >= sinceMs && (assetOk(e.assetId) || assetOk(e.agentId)) && (!q.severity || e.severity === q.severity) && (!q.status || e.status === q.status));
  const findingsAll = core.findings.filter((f) => assetOk(f.assetId) && (!q.severity || f.severity === q.severity));
  const findings = findingsAll.filter((f) => !q.status || f.status === q.status);
  const openFindings = findingsAll.filter((f) => f.status !== "closed");
  const posture = postureScores(assets, core.findings.filter((f) => assetOk(f.assetId)), core.relationships);
  const applicable = core.controls.filter((c) => c.applicable);
  const evidencedControls = new Set(core.evidenceLinks.filter((l) => l.toType === "control").map((l) => l.toId));
  const covered = applicable.filter((c) => evidencedControls.has(c.id)).length;
  const invOpen = core.investigations.filter((i) => i.status !== "closed");
  const trusts = agents.filter((g) => g.status === "active").map((g) => ({ g, tr: trustOf(g.id) }));

  const kpis = {
    aiAssets: assets.filter((a) => a.status === "active").length,
    activeAgents: agents.filter((g) => g.status === "active").length,
    models: assets.filter((a) => a.type === "model" && a.status === "active").length,
    highRiskApps: assets.filter((a) => a.type === "application" && a.status === "active" && (["HIGH", "CRITICAL"].includes(a.risk) || (posture.byApplication.find((x) => x.id === a.id)?.score ?? 100) < 60)).length,
    criticalFindings: openFindings.filter((f) => f.severity === "CRITICAL").length,
    highFindings: openFindings.filter((f) => f.severity === "HIGH").length,
    blockedActions: events.filter((e) => e.eventType === "policy.denied").length,
    exposureEvents: events.filter((e) => e.sourceSystem === "WARDEN" && (e.eventType.startsWith("exposure.") || e.eventType === "data.movement")).length,
    postureScore: posture.overall,
    openInvestigations: invOpen.length,
    complianceCoverage: applicable.length ? Math.round((covered / applicable.length) * 100) : 0,
    controlsImplemented: applicable.length ? Math.round((applicable.filter((c) => c.status === "implemented").length / applicable.length) * 100) : 0,
  };

  // Risk trend: severity-weighted open findings per bucket, plus blocked actions.
  const hourly = days <= 1;
  const buckets = hourly ? 24 : days;
  const step = hourly ? 3600_000 : 86400_000;
  const riskTrend = Array.from({ length: buckets }, (_, i) => {
    const end = Date.now() - (buckets - 1 - i) * step;
    const start = end - step;
    const risk = findingsAll.filter((f) => new Date(f.detectedAt).getTime() <= end && (!f.closedAt || new Date(f.closedAt).getTime() > end)).reduce((s, f) => s + (SEVERITY_WEIGHT[f.severity] ?? 0), 0);
    const inB = events.filter((e) => { const x = new Date(e.timestamp).getTime(); return x > start && x <= end; });
    return { t: new Date(end).toISOString(), risk, blocked: inB.filter((e) => e.eventType === "policy.denied").length, events: inB.length };
  });
  const sources = [...new Set(events.map((e) => e.sourceSystem))].sort();
  const activityTimeline = riskTrend.map((b, i) => {
    const end = new Date(b.t).getTime(), start = end - step;
    const row: Record<string, any> = { t: b.t };
    for (const src of sources) row[src] = events.filter((e) => { const x = new Date(e.timestamp).getTime(); return e.sourceSystem === src && x > start && x <= end; }).length;
    return row;
  });
  const countBy = <X,>(xs: X[], key: (x: X) => string) => {
    const m = new Map<string, number>();
    xs.forEach((x) => m.set(key(x), (m.get(key(x)) || 0) + 1));
    return [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  };
  const bands = [{ name: "0–39", min: 0, max: 39 }, { name: "40–59", min: 40, max: 59 }, { name: "60–79", min: 60, max: 79 }, { name: "80–100", min: 80, max: 100 }];
  const frameworkCoverage = FRAMEWORKS.filter((f) => applicable.some((c) => c.framework === f.key)).map((f) => {
    const cs = applicable.filter((c) => c.framework === f.key);
    return { framework: f.key, name: f.name, controls: cs.length, implemented: Math.round((cs.filter((c) => c.status === "implemented").length / cs.length) * 100), evidenced: Math.round((cs.filter((c) => evidencedControls.has(c.id)).length / cs.length) * 100) };
  });
  const sevRank = (x: string) => SEVERITIES.indexOf(x as any);
  const riskSummaries = openFindings.sort((a, b) => sevRank(a.severity) - sevRank(b.severity) || b.detectedAt.localeCompare(a.detectedAt)).slice(0, 6).map((f) => ({
    id: f.id, severity: f.severity, title: f.title, asset: f.assetId ? { id: f.assetId, name: assetMap.get(f.assetId)?.name } : null, category: f.category, remediation: f.remediation, controlIds: arr(f.controlIds), owner: f.owner,
  }));
  const ids = (type: string) => [...new Map(core.assets.filter((a) => a.type === type).map((a) => [a.id, { id: a.id, name: a.name }])).values()];
  return {
    generatedAt: new Date().toISOString(), range: q.range || "30d", demo: true, kpis,
    charts: {
      riskTrend, activityTimeline, sources,
      eventsBySeverity: SEVERITIES.map((sv) => ({ name: sv, value: events.filter((e) => e.severity === sv).length })),
      assetsByPlatform: countBy(assets.filter((a) => a.status === "active"), (a) => a.platform),
      trustDistribution: bands.map((b) => ({ name: b.name, value: trusts.filter(({ tr }) => tr.effective !== null && tr.effective >= b.min && tr.effective <= b.max).length })).concat([{ name: "Unreviewed", value: trusts.filter(({ tr }) => tr.effective === null).length }]),
      findingCategories: countBy(findings.filter((f) => q.status ? true : f.status !== "closed"), (f) => f.category),
      frameworkCoverage,
    },
    posture: { byBusinessUnit: posture.byBusinessUnit, byEnvironment: posture.byEnvironment },
    riskSummaries,
    recentEvents: events.slice(0, 8),
    filterOptions: {
      businessUnits: [...new Set(core.assets.map((a) => a.businessUnit))].sort(),
      platforms: [...new Set(core.assets.map((a) => a.platform))].sort(),
      applications: ids("application"), models: ids("model"), agents: ids("agent"),
      severities: SEVERITIES, statuses: ["new", "triaged", "in_investigation", "closed", "open", "in_progress"],
    },
  };
});
