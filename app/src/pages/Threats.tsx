import { useMemo, useState } from "react";
import { Bar, BarChart } from "recharts";
import { useApi } from "../lib/hooks";
import { fmtDateTime } from "../lib/format";
import { useInspector } from "../components/Inspector";
import { AXIS, ChartBox, Grid, Tooltip, XAxis, YAxis, tip, SERIES } from "../components/charts";
import { Async, Badge, Card, DataTable, Field, KPI, PageHeader, Select, type Column } from "../components/ui";

interface Ev { eventId: string; timestamp: string; sourceSystem: string; eventType: string; severity: string; description: string; agentId: string | null; assetId: string | null; decision: string | null; status: string; simulated: boolean }
interface Dec { id: string; decision: string; detections: { category: string; severity: string; detail: string }[] }

const CATS: { key: string; label: string; match: string[]; how: string }[] = [
  { key: "prompt_injection", label: "Prompt injection", match: ["prompt_injection"], how: "Pattern rules for instruction-override, role hijack, hidden HTML comments and exfiltration URLs in requests and untrusted documents." },
  { key: "unauthorized_tool", label: "Unauthorized tool use", match: ["unauthorized_tool"], how: "Requested tool is compared with the agent's approved tool allowlist when the policy enforces it." },
  { key: "data_disclosure", label: "Sensitive data disclosure", match: ["data_disclosure"], how: "WARDEN regex/keyword detectors (PII, PHI, FINANCIAL, CUI, SECRET) plus RESTRICTED-class access attempts." },
  { key: "excessive_permissions", label: "Excessive permissions", match: ["excessive_permissions"], how: "Requested operation is not in the agent's granted permission set." },
  { key: "suspicious_behavior", label: "Suspicious behavior", match: ["suspicious_behavior", "identity"], how: "Five or more denials in an hour (probing) and failed workload-identity verification." },
  { key: "rag_authorization", label: "RAG authorization", match: ["rag_authorization"], how: "Retrieval from a RAG pipeline not listed in the agent's authorized data." },
  { key: "unapproved_model", label: "Unapproved models", match: ["unapproved_model"], how: "Model is unapproved in the registry or differs from the agent's bound model." },
  { key: "policy_violation", label: "Policy violations", match: ["policy_violation"], how: "Missing policy (fail closed) or operation explicitly prohibited by the bound policy." },
  { key: "resource_abuse", label: "Resource abuse", match: ["resource_abuse"], how: "Request size above maxRequestChars or request rate above maxRequestsPerHour." },
];

export default function Threats() {
  const threats = useApi<{ items: Ev[] }>("/events?source=SENTINEL&type=threat&days=30&limit=500");
  const denied = useApi<{ items: Ev[] }>("/events?type=policy.denied&days=30&limit=500");
  const decisions = useApi<{ items: Dec[] }>("/gateway/decisions?limit=500");
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="SENTINEL · THREAT DETECTION" title="Threat Detection" description="Deterministic runtime detections raised by SENTINEL over the last 30 days. Detections come from rule-based checks on synthetic and console traffic — not from a live threat feed." />
      <Async state={decisions}>{(d) => <Summary decisions={d.items} />}</Async>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Threat events" subtitle="SENTINEL threat.* and policy.denied events, last 30 days" className="xl:col-span-2">
          <Async state={threats}>{(t) => <Async state={denied}>{(p) => <EventsTable rows={[...t.items, ...p.items]} />}</Async>}</Async>
        </Card>
        <Card title="Detection coverage" subtitle="How each category is detected (deterministic rules)">
          <ul className="space-y-3">{CATS.map((c) => <li key={c.key}><div className="text-sm font-medium text-fg">{c.label}</div><p className="text-xs text-fg-dim">{c.how}</p></li>)}</ul>
        </Card>
      </div>
    </div>
  );
}

function Summary({ decisions }: { decisions: Dec[] }) {
  const counts = useMemo(() => CATS.map((c) => ({ key: c.key, name: c.label, value: decisions.reduce((s, d) => s + (d.detections || []).filter((x) => c.match.includes(x.category)).length, 0) })), [decisions]);
  const total = counts.reduce((s, c) => s + c.value, 0);
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {counts.map((c) => <KPI key={c.key} label={c.name} value={c.value} tone={c.value ? (c.key === "prompt_injection" || c.key === "data_disclosure" ? "crit" : "warn") : "neutral"} sub={`of ${total} detections`} />)}
      </div>
      <Card title="Detections by category" subtitle={`From the latest ${decisions.length} gateway decisions`}>
        <ChartBox height={300} label={`Detections by category: ${counts.map((c) => `${c.name} ${c.value}`).join(", ")}`}>
          <BarChart data={counts} layout="vertical" margin={{ left: 8, right: 16, top: 4, bottom: 4 }}>
            <Grid />
            <XAxis type="number" allowDecimals={false} {...AXIS} />
            <YAxis type="category" dataKey="name" width={150} {...AXIS} />
            <Tooltip {...tip} formatter={(v: any) => [v, "Detections"]} />
            <Bar dataKey="value" fill={SERIES[0]} barSize={12} radius={[0, 4, 4, 0]} />
          </BarChart>
        </ChartBox>
      </Card>
    </div>
  );
}

function EventsTable({ rows }: { rows: Ev[] }) {
  const inspect = useInspector();
  const [sev, setSev] = useState("");
  const uniq = useMemo(() => [...new Map(rows.map((r) => [r.eventId, r])).values()].sort((a, b) => b.timestamp.localeCompare(a.timestamp)), [rows]);
  const view = sev ? uniq.filter((r) => r.severity === sev) : uniq;
  const columns: Column<Ev>[] = [
    { key: "timestamp", header: "Time", render: (e) => <span className="whitespace-nowrap text-xs">{fmtDateTime(e.timestamp)}</span> },
    { key: "severity", header: "Severity", render: (e) => <Badge>{e.severity}</Badge>, sort: (e) => ["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFORMATIONAL"].indexOf(e.severity) },
    { key: "eventType", header: "Type", render: (e) => <span className="font-mono text-xs text-cyan">{e.eventType}</span> },
    { key: "agentId", header: "Agent", render: (e) => <span className="font-mono text-xs">{e.agentId || "—"}</span> },
    { key: "decision", header: "Decision", render: (e) => (e.decision ? <Badge>{e.decision}</Badge> : "—") },
    { key: "description", header: "Description", render: (e) => <span className="text-xs text-fg-dim">{e.description}</span> },
    { key: "status", header: "Status", render: (e) => <Badge>{e.status}</Badge> },
  ];
  return (
    <DataTable rows={view} columns={columns} rowKey={(e) => e.eventId} onRowClick={(e) => inspect("event", e.eventId)} pageSize={12} initialSort={{ key: "timestamp", dir: "desc" }} empty="No threat events in this period"
      toolbar={<Field label="Severity" className="w-40">{(id) => <Select id={id} value={sev} onChange={(e) => setSev(e.target.value)} options={["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFORMATIONAL"]} placeholder="All" />}</Field>} />
  );
}
