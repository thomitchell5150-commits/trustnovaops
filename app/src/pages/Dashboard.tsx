import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Area, AreaChart, Bar, BarChart, Cell, Line, LineChart } from "recharts";
import { Activity, AlertOctagon, Bot, Boxes, Brain, Eye, FileCheck2, Gauge, ShieldBan, ShieldAlert, RotateCcw, Table2 } from "lucide-react";
import { useApi } from "../lib/hooks";
import { qs } from "../lib/api";
import { fmtAgo, titleCase } from "../lib/format";
import { Async, Badge, Button, Card, KPI, PageHeader, Select, SimBadge, cx } from "../components/ui";
import { Ref } from "../components/Inspector";
import { AXIS, ChartBox, Grid, Legend, SERIES, STATUS, Tooltip, XAxis, YAxis, legend, shortDate, shortHour, tip } from "../components/charts";

const EMPTY = { range: "30d", businessUnit: "", platform: "", application: "", model: "", agent: "", severity: "", status: "" };

export default function Dashboard() {
  const [f, setF] = useState(EMPTY);
  const state = useApi<any>(`/dashboard${qs(f)}`);
  const nav = useNavigate();
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const opts = state.data?.filterOptions;
  const active = Object.entries(f).filter(([k, v]) => v && k !== "range").length;
  return (
    <div>
      <PageHeader eyebrow="EXECUTIVE" title="Executive Dashboard" description="Enterprise AI security, data protection and governance posture computed live from the asset registry, SENTINEL decisions, WARDEN classifications, NOVA events and ACCORD evidence." actions={<Button variant="ghost" icon={<RotateCcw className="size-4" />} onClick={state.reload} loading={state.loading}>Refresh</Button>} />
      <div className="card mb-5 grid grid-cols-2 gap-2 p-3 sm:grid-cols-4 xl:grid-cols-9" role="group" aria-label="Dashboard filters">
        <FilterSel label="Time" value={f.range} onChange={set("range")} options={[{ value: "24h", label: "Last 24 hours" }, { value: "7d", label: "Last 7 days" }, { value: "30d", label: "Last 30 days" }, { value: "90d", label: "Last 90 days" }]} />
        <FilterSel label="Business unit" value={f.businessUnit} onChange={set("businessUnit")} options={opts?.businessUnits || []} all />
        <FilterSel label="Platform" value={f.platform} onChange={set("platform")} options={opts?.platforms || []} all />
        <FilterSel label="Application" value={f.application} onChange={set("application")} options={(opts?.applications || []).map((o: any) => ({ value: o.id, label: o.name }))} all />
        <FilterSel label="Model" value={f.model} onChange={set("model")} options={(opts?.models || []).map((o: any) => ({ value: o.id, label: o.name }))} all />
        <FilterSel label="Agent" value={f.agent} onChange={set("agent")} options={(opts?.agents || []).map((o: any) => ({ value: o.id, label: o.name }))} all />
        <FilterSel label="Severity" value={f.severity} onChange={set("severity")} options={opts?.severities || []} all />
        <FilterSel label="Status" value={f.status} onChange={set("status")} options={opts?.statuses || []} all />
        <div className="flex items-end"><Button size="sm" variant="ghost" className="w-full" disabled={!active && f.range === "30d"} onClick={() => setF(EMPTY)}>Reset{active ? ` (${active})` : ""}</Button></div>
      </div>
      <Async state={state}>{(d) => <Body d={d} nav={nav} f={f} />}</Async>
    </div>
  );
}

function FilterSel({ label, value, onChange, options, all }: { label: string; value: string; onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void; options: any[]; all?: boolean }) {
  const id = `f-${label.replace(/\s/g, "")}`;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="label">{label}</label>
      <Select id={id} value={value} onChange={onChange} options={options} placeholder={all ? "All" : undefined} className="py-1.5 text-xs" />
    </div>
  );
}

function Body({ d, nav, f }: { d: any; nav: (p: string) => void; f: typeof EMPTY }) {
  const k = d.kpis;
  const c = d.charts;
  const hourly = f.range === "24h";
  const fmtT = hourly ? shortHour : shortDate;
  const [tableView, setTableView] = useState(false);
  const scoreTone = (s: number) => (s >= 80 ? "ok" : s >= 60 ? "warn" : "crit");
  const trendDelta = useMemo(() => { const r = c.riskTrend; return r.length > 1 ? r[r.length - 1].risk - r[0].risk : 0; }, [c.riskTrend]);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <KPI label="AI assets" value={k.aiAssets} sub="Active in registry" icon={<Boxes className="size-4" />} onClick={() => nav("/assets")} />
        <KPI label="Active agents" value={k.activeAgents} sub="Under SENTINEL governance" icon={<Bot className="size-4" />} onClick={() => nav("/agents")} />
        <KPI label="Models" value={k.models} sub="Registered models" icon={<Brain className="size-4" />} onClick={() => nav("/assets")} />
        <KPI label="High-risk apps" value={k.highRiskApps} tone={k.highRiskApps ? "warn" : "ok"} sub="Risk HIGH+ or posture < 60" icon={<ShieldAlert className="size-4" />} onClick={() => nav("/posture")} />
        <KPI label="Critical findings" value={k.criticalFindings} tone={k.criticalFindings ? "crit" : "ok"} sub={`${k.highFindings} high severity open`} icon={<AlertOctagon className="size-4" />} onClick={() => nav("/posture")} />
        <KPI label="Blocked actions" value={k.blockedActions} tone="info" sub="SENTINEL DENY decisions" icon={<ShieldBan className="size-4" />} onClick={() => nav("/nova/events?type=policy.denied")} />
        <KPI label="Exposure events" value={k.exposureEvents} tone={k.exposureEvents ? "warn" : "ok"} sub="WARDEN exposure & movement" icon={<Activity className="size-4" />} onClick={() => nav("/warden/exposure")} />
        <KPI label="Posture score" value={k.postureScore} tone={scoreTone(k.postureScore)} sub="0–100, from open findings" icon={<Gauge className="size-4" />} onClick={() => nav("/posture")} />
        <KPI label="Open investigations" value={k.openInvestigations} tone={k.openInvestigations ? "warn" : "ok"} sub="NOVA cases" icon={<Eye className="size-4" />} onClick={() => nav("/nova/investigations")} />
        <KPI label="Compliance coverage" value={`${k.complianceCoverage}%`} tone={scoreTone(k.complianceCoverage)} sub={`Controls with evidence · ${k.controlsImplemented}% implemented`} icon={<FileCheck2 className="size-4" />} onClick={() => nav("/accord")} />
      </div>

      <div className="flex items-center justify-end gap-2 text-xs text-fg-muted">
        <SimBadge label="SYNTHETIC DATASET" /><span>Generated {fmtAgo(d.generatedAt)}</span>
        <Button size="sm" variant="ghost" icon={<Table2 className="size-3.5" />} onClick={() => setTableView((v) => !v)} aria-pressed={tableView}>{tableView ? "Show charts" : "Show data tables"}</Button>
      </div>

      {tableView ? <ChartTables c={c} fmtT={fmtT} /> : (
        <>
          <div className="grid gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2" title="Open risk exposure over time" subtitle={`Severity-weighted open findings (CRITICAL 25 · HIGH 10 · MEDIUM 4 · LOW 1) · ${trendDelta >= 0 ? "+" : ""}${trendDelta} over period`}>
              <ChartBox label="Area chart of severity-weighted open risk over time" height={230}>
                <AreaChart data={c.riskTrend} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <defs><linearGradient id="rg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={SERIES[0]} stopOpacity={0.35} /><stop offset="100%" stopColor={SERIES[0]} stopOpacity={0} /></linearGradient></defs>
                  <Grid /><XAxis dataKey="t" tickFormatter={fmtT} {...AXIS} minTickGap={24} /><YAxis {...AXIS} allowDecimals={false} />
                  <Tooltip {...tip} labelFormatter={(t: any) => new Date(t).toLocaleString()} formatter={(v) => [v, "Weighted risk"]} />
                  <Area type="monotone" dataKey="risk" stroke={SERIES[0]} strokeWidth={2} fill="url(#rg)" activeDot={{ r: 4, strokeWidth: 2, stroke: "#0e1220" }} />
                </AreaChart>
              </ChartBox>
            </Card>
            <Card title="Events by severity" subtitle="Click a bar to open matching events">
              <ChartBox label="Bar chart of events by severity" height={230}>
                <BarChart data={c.eventsBySeverity} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <Grid /><XAxis dataKey="name" {...AXIS} tickFormatter={(s) => s.slice(0, 4)} /><YAxis {...AXIS} allowDecimals={false} />
                  <Tooltip {...tip} formatter={(v) => [v, "Events"]} />
                  <Bar dataKey="value" radius={[4, 4, 0, 0]} cursor="pointer" onClick={(e: any) => nav(`/nova/events${qs({ severity: e?.name ?? e?.payload?.name })}`)}>
                    {c.eventsBySeverity.map((x: any) => <Cell key={x.name} fill={STATUS[x.name]} />)}
                  </Bar>
                </BarChart>
              </ChartBox>
            </Card>
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2" title="Activity timeline by source system" subtitle="NOVA normalized events per period">
              <ChartBox label="Stacked bar chart of events per period by source system" height={240}>
                <BarChart data={c.activityTimeline} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <Grid /><XAxis dataKey="t" tickFormatter={fmtT} {...AXIS} minTickGap={24} /><YAxis {...AXIS} allowDecimals={false} />
                  <Tooltip {...tip} labelFormatter={(t: any) => new Date(t).toLocaleString()} />
                  <Legend {...legend} />
                  {c.sources.map((s: string, i: number) => <Bar key={s} dataKey={s} stackId="a" fill={SERIES[i % SERIES.length]} stroke="#0e1220" strokeWidth={1} />)}
                </BarChart>
              </ChartBox>
            </Card>
            <Card title="Agent trust-score distribution" subtitle="Effective trust (mandatory failures → 0)">
              <ChartBox label="Bar chart of agents per trust score band" height={240}>
                <BarChart data={c.trustDistribution} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <Grid /><XAxis dataKey="name" {...AXIS} /><YAxis {...AXIS} allowDecimals={false} />
                  <Tooltip {...tip} formatter={(v) => [v, "Agents"]} />
                  <Bar dataKey="value" fill={SERIES[6]} radius={[4, 4, 0, 0]} cursor="pointer" onClick={() => nav("/agents")} />
                </BarChart>
              </ChartBox>
            </Card>
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <Card title="Assets by platform">
              <ChartBox label="Horizontal bar chart of active assets by platform" height={260}>
                <BarChart data={c.assetsByPlatform} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
                  <XAxis type="number" {...AXIS} allowDecimals={false} /><YAxis type="category" dataKey="name" {...AXIS} width={150} />
                  <Tooltip {...tip} formatter={(v) => [v, "Assets"]} />
                  <Bar dataKey="value" fill={SERIES[0]} radius={[0, 4, 4, 0]} barSize={14} cursor="pointer" onClick={() => nav("/assets")} />
                </BarChart>
              </ChartBox>
            </Card>
            <Card title="Finding categories" subtitle={f.status ? `Status: ${f.status}` : "Open findings"}>
              {c.findingCategories.length ? (
                <ChartBox label="Horizontal bar chart of findings by category" height={260}>
                  <BarChart data={c.findingCategories.map((x: any) => ({ ...x, label: titleCase(x.name) }))} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
                    <XAxis type="number" {...AXIS} allowDecimals={false} /><YAxis type="category" dataKey="label" {...AXIS} width={120} />
                    <Tooltip {...tip} formatter={(v) => [v, "Findings"]} />
                    <Bar dataKey="value" fill={SERIES[1]} radius={[0, 4, 4, 0]} barSize={14} cursor="pointer" onClick={() => nav("/posture")} />
                  </BarChart>
                </ChartBox>
              ) : <p className="py-10 text-center text-sm text-fg-muted">No findings for this filter.</p>}
            </Card>
            <Card title="Framework coverage" subtitle="Implemented vs evidence-linked (%) — evidence alone does not prove compliance">
              <ChartBox label="Grouped bar chart of framework coverage percentages" height={260}>
                <BarChart data={c.frameworkCoverage} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <Grid /><XAxis dataKey="framework" {...AXIS} tickFormatter={(s) => ({ "NIST-AI-RMF": "AI RMF", "NIST-AI-600-1": "AI 600-1", "OWASP-LLM": "OWASP", "MITRE-ATLAS": "ATLAS", "NIST-800-53": "800-53", "ISO-42001": "42001", CMMC: "CMMC", FEDRAMP: "FedRAMP" } as Record<string, string>)[s] || s} interval={0} fontSize={10} /><YAxis {...AXIS} domain={[0, 100]} />
                  <Tooltip {...tip} labelFormatter={(l) => c.frameworkCoverage.find((x: any) => x.framework === l)?.name || l} formatter={(v, n) => [`${v}%`, n]} />
                  <Legend {...legend} />
                  <Bar dataKey="implemented" name="Implemented" fill={SERIES[2]} radius={[4, 4, 0, 0]} cursor="pointer" onClick={() => nav("/accord/frameworks")} />
                  <Bar dataKey="evidenced" name="Evidence-linked" fill={SERIES[0]} radius={[4, 4, 0, 0]} cursor="pointer" onClick={() => nav("/accord/frameworks")} />
                </BarChart>
              </ChartBox>
            </Card>
          </div>
        </>
      )}

      <div className="grid gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-3" title="Actionable risk summary" subtitle="Highest-severity open findings with remediation and control references">
          {d.riskSummaries.length ? (
            <ul className="divide-y divide-line">
              {d.riskSummaries.map((r: any) => (
                <li key={r.id} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2"><Badge>{r.severity}</Badge><span className="text-sm font-medium text-white">{r.title}</span></div>
                  <p className="text-xs text-fg-dim"><span className="text-fg-muted">Action:</span> {r.remediation}</p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Ref type="finding" id={r.id} />
                    {r.asset && <Ref type="asset" id={r.asset.id} label={r.asset.name} />}
                    {r.controlIds.slice(0, 3).map((cid: string) => <Ref key={cid} type="control" id={cid} />)}
                    <span className="ml-auto text-[11px] text-fg-muted">Owner: {r.owner || "Unassigned"}</span>
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-fg-muted">No open findings for this scope.</p>}
        </Card>
        <Card className="xl:col-span-2" title="Recent events" actions={<Button size="sm" variant="ghost" onClick={() => nav("/nova/events")}>Event Explorer</Button>}>
          <ul className="space-y-2">
            {d.recentEvents.map((e: any) => (
              <li key={e.eventId} className="flex items-start gap-2 text-xs">
                <Badge>{e.severity}</Badge>
                <div className="min-w-0 flex-1"><div className="truncate text-fg">{e.description}</div><div className="font-mono text-[10.5px] text-fg-muted">{e.sourceSystem} · {e.eventType} · {fmtAgo(e.timestamp)}</div></div>
                <Ref type="event" id={e.eventId} label="View" />
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <ScoreList title="Posture by business unit" rows={d.posture.byBusinessUnit} />
        <ScoreList title="Posture by environment" rows={d.posture.byEnvironment} />
      </div>
    </div>
  );
}

function ScoreList({ title, rows }: { title: string; rows: { name: string; score: number; assets: number }[] }) {
  return (
    <Card title={title}>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.name} className="flex items-center gap-3 text-sm">
            <span className="w-40 truncate text-fg-dim">{r.name}</span>
            <div className="h-2 flex-1 overflow-hidden rounded bg-ink-600"><div className={cx("h-full rounded", r.score >= 80 ? "bg-ok" : r.score >= 60 ? "bg-warn" : "bg-crit")} style={{ width: `${r.score}%` }} /></div>
            <span className="w-10 text-right font-mono text-xs tabular-nums">{r.score}</span>
            <span className="w-16 text-right text-[11px] text-fg-muted">{r.assets} assets</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function ChartTables({ c, fmtT }: { c: any; fmtT: (t: string) => string }) {
  const T = ({ caption, head, rows }: { caption: string; head: string[]; rows: (string | number)[][] }) => (
    <div className="card overflow-x-auto p-3">
      <table className="w-full text-left text-xs"><caption className="mb-2 text-left text-sm font-semibold text-white">{caption}</caption>
        <thead><tr>{head.map((h) => <th key={h} scope="col" className="label px-2 py-1">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className="px-2 py-1 font-mono">{v}</td>)}</tr>)}</tbody></table>
    </div>
  );
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <T caption="Open risk exposure over time" head={["Period", "Weighted risk", "Blocked", "Events"]} rows={c.riskTrend.map((r: any) => [fmtT(r.t), r.risk, r.blocked, r.events])} />
      <T caption="Events by severity" head={["Severity", "Events"]} rows={c.eventsBySeverity.map((r: any) => [r.name, r.value])} />
      <T caption="Assets by platform" head={["Platform", "Assets"]} rows={c.assetsByPlatform.map((r: any) => [r.name, r.value])} />
      <T caption="Agent trust distribution" head={["Band", "Agents"]} rows={c.trustDistribution.map((r: any) => [r.name, r.value])} />
      <T caption="Finding categories" head={["Category", "Findings"]} rows={c.findingCategories.map((r: any) => [titleCase(r.name), r.value])} />
      <T caption="Framework coverage" head={["Framework", "Controls", "Implemented %", "Evidence-linked %"]} rows={c.frameworkCoverage.map((r: any) => [r.name, r.controls, r.implemented, r.evidenced])} />
    </div>
  );
}
void Line; void LineChart;
