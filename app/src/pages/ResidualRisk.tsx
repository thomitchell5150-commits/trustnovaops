import { useState } from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, Cell } from "recharts";
import { useApi } from "../lib/hooks";
import { Async, Badge, Card, Empty, KPI, PageHeader, ScoreBar, cx } from "../components/ui";
import { AXIS, ChartBox, Grid, Tooltip, XAxis, YAxis, tip } from "../components/charts";
import { AssessmentDrawer, ResidualBadge, type Assessment } from "./TrustAssessments";

const LEVELS = ["CRITICAL", "HIGH", "MODERATE", "LOW"] as const;
const LEVEL_TONE: Record<string, "crit" | "warn" | "ok" | "info"> = { CRITICAL: "crit", HIGH: "warn", MODERATE: "warn", LOW: "ok" };
interface Risk { id: string; title: string; category: string; likelihood: number; impact: number; residualLikelihood: number; residualImpact: number; treatment: string; owner: string; status: string; businessUnit: string }
const riskColor = (s: number) => (s >= 15 ? "#dc3c3d" : s >= 8 ? "#d28e05" : "#00a888");

export default function ResidualRisk() {
  const list = useApi<{ items: Assessment[] }>("/assessments");
  const findings = useApi<{ items: { id: string; assetId: string | null; severity: string }[] }>("/findings?status=active");
  const risks = useApi<{ items: Risk[] }>("/risks");
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <div>
      <PageHeader eyebrow="MISSION ASSURANCE AI" title="Residual Risk" description="Residual risk remaining after controls, for deployment trust assessments and the enterprise risk register." />
      <div className="space-y-4">
        <Async state={list}>
          {(d) => {
            const openFor = (assetId: string) => (findings.data?.items || []).filter((f) => f.assetId === assetId);
            return (
              <>
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  {LEVELS.map((l) => <KPI key={l} label={`${l} residual`} value={d.items.filter((a) => a.residualRisk === l).length} tone={LEVEL_TONE[l] === "info" ? "info" : LEVEL_TONE[l]} sub="assessments" />)}
                </div>
                {!d.items.length ? <Card><Empty title="No assessments yet"><Link className="link" to="/assurance/trust">Create a trust assessment</Link></Empty></Card> : (
                  <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-4">
                    {LEVELS.map((l) => {
                      const group = d.items.filter((a) => a.residualRisk === l).sort((x, y) => x.readiness - y.readiness);
                      return (
                        <Card key={l} title={<span className="flex items-center gap-2"><ResidualBadge value={l} />{group.length} assessment{group.length === 1 ? "" : "s"}</span>} bodyClass="p-2">
                          {group.length ? (
                            <ul className="divide-y divide-line">
                              {group.map((a) => {
                                const of = openFor(a.assetId);
                                return (
                                  <li key={a.id}>
                                    <button onClick={() => setOpenId(a.id)} className="w-full rounded px-2 py-2 text-left hover:bg-ink-700/60">
                                      <div className="flex items-start justify-between gap-2"><span className="text-sm text-fg">{a.name}</span><Badge>{a.status}</Badge></div>
                                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-fg-muted">
                                        <ScoreBar value={a.readiness} />
                                        <span>{findings.data ? `${of.length} open finding${of.length === 1 ? "" : "s"} on asset` : "…"}</span>
                                        {of.some((f) => f.severity === "CRITICAL") && <Badge>CRITICAL</Badge>}
                                      </div>
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          ) : <p className="px-2 py-4 text-sm text-fg-muted">None</p>}
                        </Card>
                      );
                    })}
                  </div>
                )}
              </>
            );
          }}
        </Async>

        <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
          <Card title="Risk register: residual scores (likelihood × impact)" subtitle={<>Sorted highest first. Manage risks in the <Link className="link" to="/accord/risks">ACCORD risk register</Link>.</>}>
            <Async state={risks}>
              {(r) => {
                const rows = r.items.filter((x) => x.status !== "closed").map((x) => ({ name: x.title, id: x.id, residual: x.residualLikelihood * x.residualImpact, owner: x.owner })).sort((a, b) => b.residual - a.residual);
                if (!rows.length) return <Empty title="No open risks in the register" />;
                return (
                  <ChartBox height={Math.max(220, rows.length * 28 + 40)} label="Residual risk score per open risk, sorted descending">
                    <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                      <Grid />
                      <XAxis type="number" domain={[0, 25]} {...AXIS} />
                      <YAxis type="category" dataKey="name" width={220} {...AXIS} tickFormatter={(v: string) => (v.length > 32 ? `${v.slice(0, 31)}…` : v)} />
                      <Tooltip {...tip} formatter={(v: any) => [v, "Residual score"]} />
                      <Bar dataKey="residual" name="Residual score" radius={[0, 4, 4, 0]} maxBarSize={16}>
                        {rows.map((x) => <Cell key={x.id} fill={riskColor(x.residual)} />)}
                      </Bar>
                    </BarChart>
                  </ChartBox>
                );
              }}
            </Async>
          </Card>
          <Card title="How residual risk is derived">
            <div className="space-y-3 text-sm text-fg-dim">
              <p>Each trust assessment averages its eight dimension scores into a <span className="text-white">readiness</span> score (0–100). Residual risk is then assigned:</p>
              <table className="w-full text-left text-xs">
                <caption className="sr-only">Residual risk thresholds</caption>
                <thead className="text-fg-muted"><tr><th scope="col" className="py-1">Condition</th><th scope="col" className="py-1">Residual</th></tr></thead>
                <tbody className="divide-y divide-line">
                  <tr><td className="py-1.5">Any open CRITICAL finding in scope, or readiness &lt; 50</td><td><ResidualBadge value="CRITICAL" /></td></tr>
                  <tr><td className="py-1.5">Readiness 50–69</td><td><ResidualBadge value="HIGH" /></td></tr>
                  <tr><td className="py-1.5">Readiness 70–84</td><td><ResidualBadge value="MODERATE" /></td></tr>
                  <tr><td className="py-1.5">Readiness ≥ 85</td><td><ResidualBadge value="LOW" /></td></tr>
                </tbody>
              </table>
              <p>An open CRITICAL finding forces CRITICAL residual risk regardless of readiness. Recorded values reflect the assessment version; recompute an assessment to pick up remediation.</p>
              <p>Risk register residual scores are <span className="text-white">residual likelihood × residual impact</span> (1–25), scored by risk owners after treatment. Bars: <span className={cx("font-mono text-red-300")}>≥15 high</span>, <span className="font-mono text-amber-300">8–14 medium</span>, <span className="font-mono text-emerald-300">&lt;8 low</span>.</p>
            </div>
          </Card>
        </div>
      </div>
      {openId && <AssessmentDrawer id={openId} onClose={() => setOpenId(null)} onChanged={list.reload} />}
    </div>
  );
}
