import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, Cell } from "recharts";
import { useApi } from "../lib/hooks";
import { Async, Badge, Card, Empty, KPI, PageHeader, ScoreBar, Select, Field, cx } from "../components/ui";
import { AXIS, ChartBox, Grid, Tooltip, XAxis, YAxis, tip } from "../components/charts";
import { AssessmentDrawer, DIMENSIONS, DIM_LABEL, ResidualBadge, scoreTone, type Assessment } from "./TrustAssessments";

const CELL: Record<string, string> = { ok: "bg-ok/15 text-emerald-200", warn: "bg-warn/15 text-amber-200", crit: "bg-crit/20 text-red-200" };
const BAR: Record<string, string> = { ok: "#00a888", warn: "#d28e05", crit: "#dc3c3d" };

export default function Readiness() {
  const list = useApi<{ items: Assessment[] }>("/assessments");
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <div>
      <PageHeader eyebrow="MISSION ASSURANCE AI" title="Deployment Readiness" description="Readiness and per-dimension scores for every trust assessment. Cells are scored ≥80 ready, ≥60 needs attention, below 60 blocking. Select an assessment to review it." />
      <Async state={list}>{(d) => <Body items={d.items} onOpen={setOpenId} />}</Async>
      {openId && <AssessmentDrawer id={openId} onClose={() => setOpenId(null)} onChanged={list.reload} />}
    </div>
  );
}

function Body({ items, onOpen }: { items: Assessment[]; onOpen: (id: string) => void }) {
  const [sel, setSel] = useState(items[0]?.id || "");
  const selected = items.find((a) => a.id === sel) || items[0];
  const gapCounts = useMemo(() => DIMENSIONS.map((k) => ({ key: k, count: items.filter((a) => (a.dimensions?.[k]?.score ?? 0) < 70).length, avg: items.length ? Math.round(items.reduce((s, a) => s + (a.dimensions?.[k]?.score ?? 0), 0) / items.length) : 0 })), [items]);
  if (!items.length) return <Card><Empty title="No assessments yet"><Link className="link" to="/assurance/trust">Create a trust assessment</Link></Empty></Card>;
  const avg = Math.round(items.reduce((s, a) => s + a.readiness, 0) / items.length);
  const chart = selected ? DIMENSIONS.map((k) => ({ name: DIM_LABEL[k], score: selected.dimensions?.[k]?.score ?? 0 })) : [];
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <KPI label="Average readiness" value={avg} tone={scoreTone(avg)} />
        <KPI label="Ready (≥80)" value={items.filter((a) => a.readiness >= 80).length} tone="ok" />
        <KPI label="Needs attention (60–79)" value={items.filter((a) => a.readiness >= 60 && a.readiness < 80).length} tone="warn" />
        <KPI label="Blocking (<60)" value={items.filter((a) => a.readiness < 60).length} tone="crit" />
      </div>
      <Card title="Readiness matrix: assessments × assurance dimensions" subtitle="Recorded scores for each assessment's current version. Select a row to open it.">
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[900px] text-left text-sm">
            <caption className="sr-only">Dimension scores per assessment</caption>
            <thead className="bg-ink-850 font-mono text-[10.5px] uppercase tracking-wider text-fg-muted">
              <tr>
                <th scope="col" className="px-3 py-2.5">Assessment</th>
                <th scope="col" className="px-3 py-2.5">Readiness</th>
                {DIMENSIONS.map((k) => <th key={k} scope="col" className="px-2 py-2.5 text-center">{DIM_LABEL[k]}</th>)}
                <th scope="col" className="px-3 py-2.5">Residual</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((a) => (
                <tr key={a.id} tabIndex={0} onClick={() => onOpen(a.id)} onKeyDown={(e) => e.key === "Enter" && onOpen(a.id)} className="cursor-pointer bg-ink-800/40 hover:bg-ink-700/60 focus:bg-ink-700/60">
                  <th scope="row" className="px-3 py-2 font-normal"><div className="text-fg">{a.name}</div><div className="font-mono text-[11px] text-fg-muted">{a.id} · v{a.version} · {a.status}</div></th>
                  <td className="px-3 py-2"><ScoreBar value={a.readiness} /></td>
                  {DIMENSIONS.map((k) => { const s = a.dimensions?.[k]?.score; return <td key={k} className="px-1 py-1 text-center" title={a.dimensions?.[k]?.detail}>{s === undefined ? "—" : <span className={cx("block rounded px-2 py-1.5 font-mono text-xs tabular-nums", CELL[scoreTone(s)])}>{s}</span>}</td>; })}
                  <td className="px-3 py-2"><ResidualBadge value={a.residualRisk} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title={`Dimension scores: ${selected?.name || ""}`} subtitle="Bar color reflects the readiness band" actions={
          <Field label="Assessment" className="w-64">{(id) => <Select id={id} value={selected?.id} onChange={(e) => setSel(e.target.value)} options={items.map((a) => ({ value: a.id, label: `${a.name} (v${a.version})` }))} />}</Field>
        }>
          <ChartBox height={280} label={`Dimension scores for ${selected?.name}`}>
            <BarChart data={chart} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <Grid />
              <XAxis dataKey="name" {...AXIS} interval={0} angle={-25} textAnchor="end" height={60} />
              <YAxis domain={[0, 100]} {...AXIS} />
              <Tooltip {...tip} />
              <Bar dataKey="score" name="Score" radius={[4, 4, 0, 0]} maxBarSize={28}>
                {chart.map((c) => <Cell key={c.name} fill={BAR[scoreTone(c.score)]} />)}
              </Bar>
            </BarChart>
          </ChartBox>
        </Card>
        <Card title="Gap summary by dimension" subtitle="Assessments scoring below 70 on each dimension, with the portfolio average">
          <ul className="space-y-2">
            {[...gapCounts].sort((a, b) => b.count - a.count).map((g) => (
              <li key={g.key} className="flex items-center justify-between gap-3 rounded border border-line bg-ink-800/50 px-3 py-2">
                <span className="text-sm text-fg">{DIM_LABEL[g.key]}</span>
                <span className="flex items-center gap-3"><ScoreBar value={g.avg} /><Badge tone={g.count ? "warn" : "ok"}>{g.count} gap{g.count === 1 ? "" : "s"}</Badge></span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
