import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Bar, BarChart, Legend } from "recharts";
import { useApi } from "../lib/hooks";
import { titleCase } from "../lib/format";
import { Async, Badge, Button, Card, Empty, ErrorState, KPI, PageHeader, ScoreBar, Spinner } from "../components/ui";
import { AXIS, ChartBox, Grid, SERIES, Tooltip, XAxis, YAxis, legend, tip } from "../components/charts";

interface Risk { id: string; title: string; description: string; category: string; likelihood: number; impact: number; residualLikelihood: number; residualImpact: number; treatment: string; owner: string; status: string; businessUnit: string }
interface Posture { scores: { overall: number; byBusinessUnit: { name: string; score: number; assets: number }[] }; severityCounts: { name: string; value: number }[] }

const inh = (r: Risk) => r.likelihood * r.impact;
const res = (r: Risk) => r.residualLikelihood * r.residualImpact;
const riskTone = (s: number) => (s >= 15 ? "crit" : s >= 8 ? "warn" : "ok");

export default function EnterpriseRisk() {
  const risks = useApi<{ items: Risk[] }>("/risks");
  const posture = useApi<Posture>("/posture");
  const findings = useApi<{ items: { severity: string }[] }>("/findings?status=active");

  const open = useMemo(() => (risks.data?.items || []).filter((r) => r.status !== "closed"), [risks.data]);
  const byBu = useMemo(() => {
    const m = new Map<string, Risk[]>();
    open.forEach((r) => m.set(r.businessUnit, [...(m.get(r.businessUnit) || []), r]));
    const avg = (xs: number[]) => Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;
    return [...m.entries()].map(([name, rs]) => ({ name, inherent: avg(rs.map(inh)), residual: avg(rs.map(res)), count: rs.length })).sort((a, b) => b.residual - a.residual);
  }, [open]);
  const top = useMemo(() => [...open].sort((a, b) => res(b) - res(a) || inh(b) - inh(a)).slice(0, 10), [open]);
  const critHigh = findings.data ? findings.data.items.filter((f) => f.severity === "CRITICAL" || f.severity === "HIGH").length : null;
  const avgResidual = open.length ? (open.reduce((s, r) => s + res(r), 0) / open.length).toFixed(1) : "—";

  return (
    <div>
      <PageHeader eyebrow="EXECUTIVE" title="Enterprise Risk" description="Executive view of AI risk: the ACCORD risk register (inherent vs. residual after treatment), open security findings and posture by business unit."
        actions={<Link to="/accord/risks"><Button icon={<ArrowRight className="size-4" aria-hidden />}>Manage risk register</Button></Link>} />
      {risks.error ? <ErrorState error={risks.error} onRetry={risks.reload} /> : !risks.data ? <Spinner /> : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <KPI label="Open risks" value={open.length} sub={`${risks.data.items.length} in register`} />
            <KPI label="Inherent score ≥ 15" value={open.filter((r) => inh(r) >= 15).length} tone="crit" sub="before treatment" />
            <KPI label="Avg residual score" value={avgResidual} tone={open.length ? riskTone(Number(avgResidual)) : "neutral"} sub="likelihood × impact (1–25)" />
            <KPI label="Open critical / high findings" value={critHigh ?? "…"} tone={critHigh ? "crit" : "ok"} sub={<Link className="link" to="/posture">View posture</Link>} />
            <KPI label="Overall posture score" value={posture.data ? posture.data.scores.overall : posture.error ? "—" : "…"} tone={posture.data ? (posture.data.scores.overall >= 80 ? "ok" : posture.data.scores.overall >= 60 ? "warn" : "crit") : "neutral"} sub="active AI assets" />
          </div>

          <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
            <Card title="Average inherent vs. residual risk score by business unit" subtitle="Open risks only. The gap between the bars is the risk reduction delivered by treatment.">
              {byBu.length ? (
                <ChartBox height={300} label="Grouped bar chart of average inherent and residual risk score per business unit">
                  <BarChart data={byBu} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <Grid />
                    <XAxis dataKey="name" {...AXIS} interval={0} />
                    <YAxis domain={[0, 25]} {...AXIS} />
                    <Tooltip {...tip} />
                    <Legend {...legend} />
                    <Bar dataKey="inherent" name="Inherent" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={22} />
                    <Bar dataKey="residual" name="Residual" fill={SERIES[1]} radius={[4, 4, 0, 0]} maxBarSize={22} />
                  </BarChart>
                </ChartBox>
              ) : <Empty title="No open risks" />}
            </Card>
            <Card title="Posture score by business unit" subtitle="Average posture of active assets; lowest first">
              <Async state={posture}>
                {(p) => p.scores.byBusinessUnit.length ? (
                  <ul className="space-y-2.5">
                    {p.scores.byBusinessUnit.map((b) => (
                      <li key={b.name} className="flex items-center justify-between gap-3">
                        <span className="text-sm text-fg">{b.name}<span className="ml-2 text-xs text-fg-muted">{b.assets} asset{b.assets === 1 ? "" : "s"}</span></span>
                        <ScoreBar value={b.score} />
                      </li>
                    ))}
                  </ul>
                ) : <Empty title="No active assets" />}
              </Async>
            </Card>
          </div>

          <Card title="Top risks by residual score" subtitle="Ten highest open risks after treatment" actions={<Link className="link text-xs" to="/accord/risks">Open register</Link>}>
            {top.length ? (
              <div className="overflow-x-auto rounded-lg border border-line">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <caption className="sr-only">Top risks by residual score</caption>
                  <thead className="bg-ink-850 font-mono text-[10.5px] uppercase tracking-wider text-fg-muted">
                    <tr>{["Risk", "Business unit", "Category", "Inherent", "Residual", "Treatment", "Owner", "Status"].map((h) => <th key={h} scope="col" className="px-3 py-2.5">{h}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {top.map((r) => (
                      <tr key={r.id} className="bg-ink-800/40">
                        <td className="px-3 py-2.5"><div className="text-fg">{r.title}</div><div className="font-mono text-[11px] text-fg-muted">{r.id}</div></td>
                        <td className="px-3 py-2.5">{r.businessUnit}</td>
                        <td className="px-3 py-2.5 text-fg-dim">{titleCase(r.category)}</td>
                        <td className="px-3 py-2.5"><Badge tone={riskTone(inh(r))}>{`${inh(r)} (${r.likelihood}×${r.impact})`}</Badge></td>
                        <td className="px-3 py-2.5"><Badge tone={riskTone(res(r))}>{`${res(r)} (${r.residualLikelihood}×${r.residualImpact})`}</Badge></td>
                        <td className="px-3 py-2.5"><Badge tone="info">{r.treatment}</Badge></td>
                        <td className="px-3 py-2.5">{r.owner}</td>
                        <td className="px-3 py-2.5"><Badge>{r.status}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <Empty title="No open risks" />}
          </Card>
        </div>
      )}
    </div>
  );
}
