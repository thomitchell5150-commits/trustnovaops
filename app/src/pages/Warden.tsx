import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Database, Lock, ScanSearch, ShieldAlert, Fingerprint } from "lucide-react";
import { Bar, BarChart, Cell, Pie, PieChart } from "recharts";
import { Async, Badge, Button, Card, Code, DataTable, Empty, Field, KPI, Notice, PageHeader, SimBadge, Textarea } from "../components/ui";
import { Ref } from "../components/Inspector";
import { AXIS, CLASS_COLORS, ChartBox, Grid, Legend, SERIES, Tooltip, XAxis, YAxis, legend, tip } from "../components/charts";
import { useAction, useApi } from "../lib/hooks";
import { api } from "../lib/api";
import { fmtDateTime } from "../lib/format";

const CLASSES = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"] as const;

export default function Warden() {
  const state = useApi<any>("/warden/overview");
  const pol = useApi<any>("/policies/POL-FIN-001");
  return (
    <div>
      <PageHeader eyebrow="WARDEN" title="WARDEN Data Security" description="Classifies data feeding AI systems and detects sensitive content (PII, PHI, CUI, financial data, secrets). Classification results drive SENTINEL runtime enforcement." actions={<>
        <Link to="/warden/classification" className="link text-sm">Classification</Link>
        <Link to="/warden/discovery" className="link text-sm">Discovery</Link>
        <Link to="/warden/exposure" className="link text-sm">Exposure</Link>
        <Link to="/warden/access-policies" className="link text-sm">Access policies</Link>
      </>} />
      <Responsibility />
      <Async state={state}>{(d) => <Overview d={d} />}</Async>
      <div className="mt-6 grid gap-4 xl:grid-cols-2">
        <ClassifyConsole />
        <Card title="Sample policy matrix — Financial Analysis Agent" subtitle="Read live from ACCORD policy POL-FIN-001">
          <Async state={pol}>{(p) => <PolicyMatrix p={p.policy} />}</Async>
        </Card>
      </div>
      <div className="mt-6">
        <Card title="Recent classification events" subtitle="WARDEN data.classified events in the last 30 days">
          <Async state={state}>{(d) => (
            <DataTable rows={d.classificationEvents} rowKey={(e: any) => e.eventId} pageSize={10} empty="No classification events" initialSort={{ key: "timestamp", dir: "desc" }}
              columns={[
                { key: "eventId", header: "Event", render: (e: any) => <Ref type="event" id={e.eventId} /> },
                { key: "timestamp", header: "Time", render: (e: any) => <span className="font-mono text-xs">{fmtDateTime(e.timestamp)}</span> },
                { key: "severity", header: "Severity", render: (e: any) => <Badge>{e.severity}</Badge> },
                { key: "description", header: "Description", render: (e: any) => <span className="text-fg-dim">{e.description}</span> },
                { key: "assetId", header: "Asset", render: (e: any) => (e.assetId ? <Ref type="asset" id={e.assetId} /> : "—") },
                { key: "sim", header: "Data", render: (e: any) => (e.simulated ? <SimBadge /> : <Badge>LIVE</Badge>) },
              ]} />
          )}</Async>
        </Card>
      </div>
    </div>
  );
}

function Responsibility() {
  const steps = [
    { m: "WARDEN", t: "classifies", d: "Detects sensitive content and labels data", icon: <ScanSearch className="size-4" aria-hidden /> },
    { m: "SENTINEL", t: "enforces", d: "Applies policy decisions at runtime", icon: <Lock className="size-4" aria-hidden /> },
    { m: "NOVA", t: "monitors", d: "Correlates events and threats", icon: <ShieldAlert className="size-4" aria-hidden /> },
    { m: "ACCORD", t: "stores evidence", d: "Links evidence to controls", icon: <Fingerprint className="size-4" aria-hidden /> },
  ];
  return (
    <ol aria-label="Module responsibilities" className="mb-6 grid gap-2 md:grid-cols-4">
      {steps.map((s, i) => (
        <li key={s.m} className="card relative flex items-start gap-3 p-3">
          <span className="mt-0.5 text-cyan">{s.icon}</span>
          <div><div className="text-sm text-white"><span className="font-mono text-cyan">{s.m}</span> {s.t}</div><div className="text-xs text-fg-muted">{s.d}</div></div>
          {i < steps.length - 1 && <ArrowRight className="absolute -right-3 top-1/2 z-10 hidden size-4 -translate-y-1/2 text-fg-muted md:block" aria-hidden />}
        </li>
      ))}
    </ol>
  );
}

function Overview({ d }: { d: any }) {
  const restricted = d.sources.filter((s: any) => s.classification === "RESTRICTED").length;
  const tot = (k: string) => d.detectionTotals.find((x: any) => x.name === k)?.value || 0;
  const sensitive = ["PII", "PHI", "CUI", "SECRET"].reduce((s, k) => s + tot(k), 0);
  const cls = d.byClassification.filter((x: any) => x.value > 0);
  return (
    <>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <KPI label="Data sources & RAG" value={d.sources.length} sub="Registered for classification" icon={<Database className="size-4" />} />
        <KPI label="RESTRICTED sources" value={restricted} tone={restricted ? "crit" : "ok"} sub="Highest sensitivity tier" />
        <KPI label="PII / PHI / CUI / SECRET" value={sensitive} tone={sensitive ? "warn" : "ok"} sub={`PII ${tot("PII")} · PHI ${tot("PHI")} · CUI ${tot("CUI")} · SECRET ${tot("SECRET")}`} />
        <KPI label="Exposure events (30d)" value={d.exposure.length} tone={d.exposure.length ? "warn" : "ok"} sub="Public shares, movement, secrets" />
      </div>
      <div className="mt-6 grid gap-4 xl:grid-cols-2">
        <Card title="Sources by classification" subtitle="Current labels on data sources and RAG pipelines">
          {cls.length ? (
            <ChartBox label={`Sources by classification: ${d.byClassification.map((x: any) => `${x.name} ${x.value}`).join(", ")}`}>
              <PieChart>
                <Pie data={cls} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="80%" paddingAngle={2} stroke="#0b0f19">
                  {cls.map((x: any) => <Cell key={x.name} fill={CLASS_COLORS[x.name]} />)}
                </Pie>
                <Tooltip {...tip} />
                <Legend {...legend} />
              </PieChart>
            </ChartBox>
          ) : <Empty title="No data sources registered" />}
        </Card>
        <Card title="Detection totals" subtitle="From the latest scan of each source" actions={<SimBadge />}>
          {d.detectionTotals.length ? (
            <ChartBox label={`Detection totals: ${d.detectionTotals.map((x: any) => `${x.name} ${x.value}`).join(", ")}`}>
              <BarChart data={d.detectionTotals} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <Grid />
                <XAxis dataKey="name" {...AXIS} />
                <YAxis allowDecimals={false} {...AXIS} />
                <Tooltip {...tip} />
                <Bar dataKey="value" name="Detections" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ChartBox>
          ) : <Empty title="No scans yet"><Link to="/warden/discovery" className="link">Run a discovery scan</Link></Empty>}
        </Card>
      </div>
    </>
  );
}

function ClassifyConsole() {
  const [text, setText] = useState("Please send the Q3 payroll file for Jane Roe (SSN 987-65-4320, jane.roe@example.com).");
  const [res, setRes] = useState<any>(null);
  const { pending, run } = useAction();
  return (
    <Card title="Classification console" subtitle="Classify ad-hoc text with WARDEN detectors" actions={<SimBadge label="NOT PERSISTED" />}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; run(() => api.post("/warden/classify", { text }), { onDone: setRes }); }}>
        <Field label="Text to classify" hint="Use synthetic data only. Content is scanned in memory and not persisted.">{(id) => <Textarea id={id} value={text} onChange={(e) => setText(e.target.value)} maxLength={50000} required />}</Field>
        <Button type="submit" variant="primary" loading={pending} disabled={!text.trim()} icon={<ScanSearch className="size-4" aria-hidden />}>Classify</Button>
      </form>
      {res && (
        <div className="mt-4 space-y-3 border-t border-line pt-4" aria-live="polite">
          <div className="flex flex-wrap items-center gap-2"><span className="label">Classification</span><Badge>{res.classification}</Badge>{res.labels.map((l: string) => <Badge key={l} tone="info">{l}</Badge>)}</div>
          <div className="flex flex-wrap gap-2 text-xs">{Object.entries(res.counts || {}).length ? Object.entries(res.counts).map(([k, v]) => <span key={k} className="rounded border border-line-strong px-2 py-0.5 font-mono">{k}: {String(v)}</span>) : <span className="text-fg-muted">No sensitive patterns detected</span>}</div>
          <div><div className="label mb-1">Redacted output</div><pre className="whitespace-pre-wrap rounded-md border border-line bg-ink-950 p-3 font-mono text-[12px] text-fg-dim">{res.redacted}</pre></div>
          <Notice>Not persisted — this console does not create events or evidence.</Notice>
        </div>
      )}
    </Card>
  );
}

function PolicyMatrix({ p }: { p: any }) {
  const r = p.rules || {};
  return (
    <div className="space-y-3">
      <div className="text-sm text-white">{p.name} <Code>{p.id} v{p.version}</Code> <Badge>{p.status}</Badge></div>
      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full text-sm">
          <thead className="bg-ink-850 text-fg-muted"><tr>{CLASSES.map((c) => <th key={c} scope="col" className="px-3 py-2 text-left font-mono text-[10.5px] uppercase tracking-wider">{c}</th>)}</tr></thead>
          <tbody><tr>{CLASSES.map((c) => <td key={c} className="px-3 py-3"><Badge>{r.classificationDecisions?.[c] || "DENY"}</Badge></td>)}</tr></tbody>
        </table>
      </div>
      <p className="text-xs text-fg-muted">{p.description}</p>
      <Link to="/accord/policies" className="link text-xs">Edit in ACCORD policies</Link>
    </div>
  );
}

