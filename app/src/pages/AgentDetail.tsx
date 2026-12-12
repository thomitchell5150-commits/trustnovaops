import { useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, BadgeCheck, Pencil, ShieldAlert } from "lucide-react";
import { Bar, BarChart, Cell } from "recharts";
import { api } from "../lib/api";
import { useAction, useApi, toast } from "../lib/hooks";
import { useSession } from "../lib/session";
import { fmtDateTime } from "../lib/format";
import { Ref, useInspector } from "../components/Inspector";
import { AXIS, ChartBox, Grid, Tooltip, XAxis, YAxis, tip, SERIES } from "../components/charts";
import { Async, Badge, Button, Card, Code, DataTable, Drawer, Empty, Field, Input, KV, MultiCheck, Notice, PageHeader, Select, SimBadge, Textarea, cx, type Column } from "../components/ui";

const OPERATIONS = ["read", "query", "summarize", "export", "write", "delete", "send_email", "fetch_url", "create_ticket", "comment", "admin"];
const CLASSES = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"];
const DIM_LABEL: Record<string, string> = { identity: "Identity", privileges: "Privileges", dataAccess: "Data access", runtime: "Runtime", auditability: "Auditability" };

interface Review { id: string; scores: Record<string, number>; mandatoryFailures: string[]; reviewer: string; createdAt: string; notes: string }
interface Trust { raw: number | null; effective: number | null; overridden: boolean; band: string; review: Review | null }
interface RefItem { id: string; name: string; classification?: string; status: string }
interface Detail {
  agent: { id: string; name: string; owner: string; purpose: string; identity: string; identityVerified: boolean; permissions: string[]; approvedTools: string[]; authorizedData: string[]; policyId: string | null; environment: string; businessUnit: string; risk: string; status: string; demo: boolean; applicationId: string | null; modelId: string | null };
  asset: { classification: string } | null;
  policy: { id: string; name: string; version: number; status: string; description: string; rules: { classificationDecisions: Record<string, string>; requireVerifiedIdentity: boolean; requireApprovedModel: boolean; enforceToolAllowlist: boolean; enforceDataAuthorization: boolean; injectionAction: string; deniedOperations: string[]; approvalOperations: string[]; maxRequestChars: number; maxRequestsPerHour: number } } | null;
  trust: Trust; weights: Record<string, number>; dimensions: string[]; reviews: Review[];
  model: { id: string; name: string; approved: boolean } | null; application: { id: string; name: string } | null;
  tools: RefItem[]; data: RefItem[];
  decisions: { id: string; decision: string; operation: string; dataSourceId: string | null; classification: string | null; createdAt: string; approvalStatus: string | null }[];
  findings: { id: string; title: string; severity: string; status: string }[];
  evidence: { id: string; title: string; type: string; collectedAt: string; simulated: boolean }[];
  events: { eventId: string; eventType: string; severity: string; description: string; timestamp: string; decision: string | null }[];
  testRuns: { id: string; testId: string; passed: boolean; severity: string; runAt: string; evidenceId: string | null; findingId: string | null }[];
}

export default function AgentDetail() {
  const { id = "" } = useParams();
  const state = useApi<Detail>(`/agents/${encodeURIComponent(id)}`);
  return (
    <div>
      <Link to="/agents" className="link mb-3 inline-flex items-center gap-1 text-sm"><ArrowLeft className="size-4" aria-hidden />Back to agents</Link>
      <Async state={state}>{(d) => <Body d={d} reload={state.reload} />}</Async>
    </div>
  );
}

function Body({ d, reload }: { d: Detail; reload: () => void }) {
  const { can } = useSession();
  const inspect = useInspector();
  const { pending, run } = useAction();
  const [edit, setEdit] = useState(false);
  const g = d.agent;
  const canVerify = can("settings:write");
  const canWrite = can("agents:write");

  const decisionCols: Column<Detail["decisions"][number]>[] = [
    { key: "id", header: "Decision", render: (x) => <Ref type="decision" id={x.id} /> },
    { key: "decision", header: "Result", render: (x) => <div className="flex gap-1"><Badge>{x.decision}</Badge>{x.approvalStatus && <Badge>{x.approvalStatus}</Badge>}</div> },
    { key: "operation", header: "Operation", render: (x) => <Code>{x.operation}</Code> },
    { key: "dataSourceId", header: "Data source", render: (x) => (x.dataSourceId ? <Ref type="asset" id={x.dataSourceId} /> : "—") },
    { key: "classification", header: "Class", render: (x) => (x.classification ? <Badge>{x.classification}</Badge> : "—") },
    { key: "createdAt", header: "Time", render: (x) => <span className="whitespace-nowrap text-xs">{fmtDateTime(x.createdAt)}</span> },
  ];

  return (
    <div className="space-y-4">
      <PageHeader eyebrow={`SENTINEL · AGENT ${g.id}`} title={g.name} demo={g.demo}
        description={<>{g.purpose}<span className="mt-2 flex flex-wrap gap-2"><Badge>{g.risk}</Badge><Badge>{g.status}</Badge><Badge tone="neutral">{g.environment}</Badge><Badge tone="neutral">{g.businessUnit}</Badge>{d.asset && <Badge>{d.asset.classification}</Badge>}</span></>}
        actions={<div className="card flex items-center gap-3 px-4 py-2"><div><div className="label">Trust</div><div className="font-display text-3xl text-white">{d.trust.effective ?? "—"}</div></div><div className="flex flex-col gap-1"><Badge>{d.trust.band.startsWith("UNTRUSTED") ? "UNTRUSTED" : d.trust.band}</Badge>{d.trust.overridden && <Badge tone="crit">OVERRIDDEN</Badge>}</div></div>} />

      <div className="grid gap-4 xl:grid-cols-3">
        <TrustBreakdown d={d} />
        <ReviewForm agentId={g.id} dims={d.dimensions} onDone={reload} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Workload identity" actions={<SimBadge label="SIMULATED IdP" />}>
          <KV rows={[["Identity", <Code>{g.identity}</Code>], ["Status", <Badge tone={g.identityVerified ? "ok" : "crit"}>{g.identityVerified ? "VERIFIED" : "UNVERIFIED"}</Badge>], ["Owner", g.owner], ["Application", d.application ? <Ref type="asset" id={d.application.id} label={d.application.name} /> : "—"], ["Model", d.model ? <span className="flex flex-wrap items-center gap-1"><Ref type="asset" id={d.model.id} label={d.model.name} />{!d.model.approved && <Badge tone="warn">UNAPPROVED</Badge>}</span> : "—"]]} />
          {!g.identityVerified && <div className="mt-3"><Notice tone="warn">Unverified identities are denied by SENTINEL (fail closed).</Notice></div>}
          <Button className="mt-3" size="sm" icon={<BadgeCheck className="size-4" />} loading={pending} disabled={!canVerify} title={canVerify ? "Format/registry check only — real verification needs an IdP connector" : "Requires settings:write permission"}
            onClick={() => run(() => api.post<{ verified: boolean; evidenceId: string }>(`/agents/${g.id}/verify-identity`), { success: (r) => `Identity ${r.verified ? "verified" : "FAILED verification"} (simulated) — evidence ${r.evidenceId}`, onDone: reload })}>Verify identity (SIMULATED)</Button>
        </Card>
        <Card title="Access grants" className="lg:col-span-2" actions={<Button size="sm" icon={<Pencil className="size-3.5" />} disabled={!canWrite} title={canWrite ? undefined : "Requires agents:write permission"} onClick={() => setEdit(true)}>Edit access</Button>}>
          <div className="grid gap-4 md:grid-cols-3">
            <div><div className="label mb-2">Permissions</div><div className="flex flex-wrap gap-1">{g.permissions.length ? g.permissions.map((p) => <Badge key={p} tone={["delete", "admin", "write"].includes(p) ? "high" : "neutral"}>{p}</Badge>) : <span className="text-sm text-fg-muted">None</span>}</div></div>
            <div><div className="label mb-2">Approved tools</div>
              <ul className="space-y-1">{d.tools.length ? d.tools.map((t) => <li key={t.id} className="flex flex-wrap items-center gap-1 text-sm"><Ref type="asset" id={t.id} />{t.status === "missing" ? <Badge tone="crit" title="Tool is not in the asset registry">MISSING FROM REGISTRY</Badge> : <span className="text-xs text-fg-dim">{t.name}</span>}{t.status === "inactive" && <Badge>inactive</Badge>}</li>) : <li className="text-sm text-fg-muted">None</li>}</ul></div>
            <div><div className="label mb-2">Authorized data</div>
              <ul className="space-y-1">{d.data.length ? d.data.map((t) => <li key={t.id} className="flex flex-wrap items-center gap-1 text-sm"><Ref type="asset" id={t.id} />{t.classification && <Badge>{t.classification}</Badge>}{t.status === "missing" ? <Badge tone="crit">MISSING</Badge> : <span className="text-xs text-fg-dim">{t.name}</span>}</li>) : <li className="text-sm text-fg-muted">None</li>}</ul>
              {d.data.some((x) => x.classification === "RESTRICTED") && <p className="mt-2 flex items-center gap-1 text-xs text-crit"><ShieldAlert className="size-3.5" aria-hidden />Has RESTRICTED data access</p>}</div>
          </div>
        </Card>
      </div>

      <Card title="Bound runtime policy" actions={d.policy ? <Ref type="policy" id={d.policy.id} label={`${d.policy.id} v${d.policy.version} — edit in ACCORD`} /> : undefined}>
        {d.policy ? (
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <p className="mb-3 text-sm text-fg-dim"><strong className="text-fg">{d.policy.name}</strong> · <Badge>{d.policy.status}</Badge> — {d.policy.description}</p>
              <table className="w-full text-sm"><thead className="font-mono text-[10.5px] uppercase text-fg-muted"><tr>{CLASSES.map((c) => <th key={c} scope="col" className="px-2 py-1 text-left">{c}</th>)}</tr></thead>
                <tbody><tr>{CLASSES.map((c) => <td key={c} className="px-2 py-1"><Badge>{d.policy!.rules.classificationDecisions[c] || "DENY"}</Badge></td>)}</tr></tbody></table>
            </div>
            <KV rows={[["Verified identity", d.policy.rules.requireVerifiedIdentity ? "required" : "not required"], ["Approved model", d.policy.rules.requireApprovedModel ? "required" : "not required"], ["Tool allowlist", d.policy.rules.enforceToolAllowlist ? "enforced" : "off"], ["Data authorization", d.policy.rules.enforceDataAuthorization ? "enforced" : "off"], ["Prompt injection", <Badge>{d.policy.rules.injectionAction}</Badge>], ["Denied ops", d.policy.rules.deniedOperations.join(", ") || "—"], ["Approval ops", d.policy.rules.approvalOperations.join(", ") || "—"], ["Limits", `${d.policy.rules.maxRequestChars} chars · ${d.policy.rules.maxRequestsPerHour} req/h`]]} />
          </div>
        ) : <Notice tone="crit">No runtime policy is bound. SENTINEL denies every request from this agent (fail closed).</Notice>}
      </Card>

      <Card title="Execution history" subtitle="Latest 50 SENTINEL decisions for this agent">
        <DataTable rows={d.decisions} columns={decisionCols} rowKey={(x) => x.id} onRowClick={(x) => inspect("decision", x.id)} pageSize={10} empty="No gateway decisions yet" />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={`Findings (${d.findings.length})`}>
          {d.findings.length ? <ul className="space-y-2">{d.findings.map((f) => <li key={f.id} className="flex flex-wrap items-center gap-2 text-sm"><Ref type="finding" id={f.id} /><Badge>{f.severity}</Badge><Badge>{f.status}</Badge><span className="text-fg-dim">{f.title}</span></li>)}</ul> : <Empty title="No findings" />}
        </Card>
        <Card title={`Evidence (${d.evidence.length})`}>
          {d.evidence.length ? <ul className="space-y-2">{d.evidence.map((e) => <li key={e.id} className="flex flex-wrap items-center gap-2 text-sm"><Ref type="evidence" id={e.id} /><span className="text-fg-dim">{e.title}</span>{e.simulated && <SimBadge />}<span className="ml-auto text-xs text-fg-muted">{fmtDateTime(e.collectedAt)}</span></li>)}</ul> : <Empty title="No evidence linked" />}
        </Card>
        <Card title={`Events (${d.events.length})`}>
          {d.events.length ? <ul className="max-h-96 space-y-2 overflow-auto">{d.events.map((e) => <li key={e.eventId} className="text-sm"><div className="flex flex-wrap items-center gap-2"><Ref type="event" id={e.eventId} /><Badge>{e.severity}</Badge>{e.decision && <Badge>{e.decision}</Badge>}<span className="font-mono text-[11px] text-fg-muted">{e.eventType}</span><span className="ml-auto text-xs text-fg-muted">{fmtDateTime(e.timestamp)}</span></div><p className="mt-0.5 text-xs text-fg-dim">{e.description}</p></li>)}</ul> : <Empty title="No events" />}
        </Card>
        <Card title={`Security test runs (${d.testRuns.length})`} actions={<Link to="/testing" className="link text-xs">Open testing</Link>}>
          {d.testRuns.length ? <ul className="space-y-2">{d.testRuns.map((t) => <li key={t.id} className="flex flex-wrap items-center gap-2 text-sm"><span className="font-mono text-xs text-cyan">{t.testId}</span><Badge>{t.passed ? "PASS" : "FAIL"}</Badge><Badge>{t.severity}</Badge>{t.evidenceId && <Ref type="evidence" id={t.evidenceId} />}{t.findingId && <Ref type="finding" id={t.findingId} />}<span className="ml-auto text-xs text-fg-muted">{fmtDateTime(t.runAt)}</span></li>)}</ul> : <Empty title="No test runs" />}
        </Card>
      </div>
      {edit && <EditAccess d={d} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); reload(); }} />}
    </div>
  );
}

function TrustBreakdown({ d }: { d: Detail }) {
  const r = d.trust.review;
  const total = d.dimensions.reduce((s, k) => s + (d.weights[k] || 0), 0) || 1;
  const rows = d.dimensions.map((k) => ({ key: k, name: DIM_LABEL[k] || k, score: r ? Number(r.scores[k]) || 0 : 0, weight: d.weights[k] || 0, contribution: r ? Math.round(((Number(r.scores[k]) || 0) * (d.weights[k] || 0)) / total * 10) / 10 : 0 }));
  return (
    <Card title="Trust breakdown" subtitle={r ? `Latest review ${r.id} by ${r.reviewer} · ${fmtDateTime(r.createdAt)}` : "No review recorded"} className="xl:col-span-2">
      {!r ? <Empty title="Agent has not been reviewed">Trust is UNREVIEWED until a review is recorded.</Empty> : (
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <ChartBox height={200} label={`Trust dimension scores: ${rows.map((x) => `${x.name} ${x.score}`).join(", ")}`}>
              <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 16, top: 4, bottom: 4 }}>
                <Grid />
                <XAxis type="number" domain={[0, 100]} {...AXIS} />
                <YAxis type="category" dataKey="name" width={84} {...AXIS} />
                <Tooltip {...tip} formatter={(v: any) => [v, "Score"]} />
                <Bar dataKey="score" barSize={12} radius={[0, 4, 4, 0]}>{rows.map((x) => <Cell key={x.key} fill={SERIES[0]} />)}</Bar>
              </BarChart>
            </ChartBox>
          </div>
          <div>
            <table className="w-full text-sm">
              <thead className="font-mono text-[10.5px] uppercase text-fg-muted"><tr><th className="py-1 text-left">Dimension</th><th className="py-1 text-right">Score</th><th className="py-1 text-right">Weight</th><th className="py-1 text-right">Contrib.</th></tr></thead>
              <tbody className="divide-y divide-line">{rows.map((x) => <tr key={x.key}><td className="py-1.5">{x.name}</td><td className="py-1.5 text-right font-mono">{x.score}</td><td className="py-1.5 text-right font-mono text-fg-dim">{x.weight}</td><td className="py-1.5 text-right font-mono">{x.contribution}</td></tr>)}</tbody>
            </table>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <Stat label="Raw" value={d.trust.raw ?? "—"} />
              <Stat label="Effective" value={d.trust.effective ?? "—"} tone={d.trust.overridden ? "text-crit" : undefined} />
              <Stat label="Band" value={<Badge>{d.trust.band.startsWith("UNTRUSTED") ? "UNTRUSTED" : d.trust.band}</Badge>} />
            </div>
            {r.mandatoryFailures.length > 0 && <div className="mt-3"><Notice tone="crit"><strong>Mandatory failures override the score to 0:</strong><ul className="ml-4 mt-1 list-disc">{r.mandatoryFailures.map((m, i) => <li key={i}>{m}</li>)}</ul></Notice></div>}
            {r.notes && <p className="mt-2 text-xs text-fg-dim">Notes: {r.notes}</p>}
          </div>
        </div>
      )}
    </Card>
  );
}
const Stat = ({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) => (
  <div className="rounded-md border border-line bg-ink-850 p-2"><div className="label">{label}</div><div className={cx("mt-1 font-mono text-lg text-white", tone)}>{value}</div></div>
);

function ReviewForm({ agentId, dims, onDone }: { agentId: string; dims: string[]; onDone: () => void }) {
  const { can } = useSession();
  const { pending, run } = useAction();
  const [scores, setScores] = useState<Record<string, string>>(Object.fromEntries(dims.map((k) => [k, "80"])));
  const [failures, setFailures] = useState("");
  const [notes, setNotes] = useState("");
  const allowed = can("agents:review");
  const submit = () => {
    const parsed: Record<string, number> = {};
    for (const k of dims) {
      const n = Number(scores[k]);
      if (!Number.isInteger(n) || n < 0 || n > 100) return toast(`${DIM_LABEL[k] || k} must be an integer 0–100`, "error");
      parsed[k] = n;
    }
    const mandatoryFailures = failures.split("\n").map((s) => s.trim()).filter(Boolean);
    run(() => api.post<{ trust: Trust }>(`/agents/${agentId}/reviews`, { scores: parsed, mandatoryFailures, notes }), { success: (r) => `Review recorded — trust ${r.trust.effective} (${r.trust.band})`, onDone: () => { setFailures(""); setNotes(""); onDone(); } });
  };
  return (
    <Card title="Add trust review" subtitle="Recorded as ACCORD evidence">
      {!allowed && <div className="mb-3"><Notice tone="warn">Requires agents:review permission.</Notice></div>}
      <fieldset disabled={!allowed} className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          {dims.map((k) => <Field key={k} label={`${DIM_LABEL[k] || k} (0–100)`}>{(id) => <Input id={id} type="number" min={0} max={100} value={scores[k]} onChange={(e) => setScores((s) => ({ ...s, [k]: e.target.value }))} />}</Field>)}
        </div>
        <Field label="Mandatory failures" hint="One per line. Any entry overrides the effective score to 0.">{(id) => <Textarea id={id} value={failures} onChange={(e) => setFailures(e.target.value)} className="min-h-16" />}</Field>
        <Field label="Notes">{(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} className="min-h-16 font-sans" />}</Field>
        <Button variant="primary" loading={pending} onClick={submit} title={allowed ? undefined : "Requires agents:review permission"}>Record review</Button>
      </fieldset>
    </Card>
  );
}

function EditAccess({ d, onClose, onSaved }: { d: Detail; onClose: () => void; onSaved: () => void }) {
  const assets = useApi<{ items: { id: string; name: string; type: string; classification: string }[] }>("/assets");
  const policies = useApi<{ items: { id: string; name: string; status: string }[] }>("/policies");
  const { pending, run } = useAction();
  const g = d.agent;
  const [b, setB] = useState({ permissions: g.permissions, approvedTools: g.approvedTools, authorizedData: g.authorizedData, policyId: g.policyId || "", identity: g.identity });
  const list = assets.data?.items || [];
  const toolOpts = list.filter((a) => a.type === "tool").map((a) => ({ value: a.id, label: `${a.id} ${a.name}` }));
  g.approvedTools.filter((t) => !toolOpts.some((o) => o.value === t)).forEach((t) => toolOpts.push({ value: t, label: `${t} (missing from registry)` }));
  const dataOpts = list.filter((a) => a.type === "data_source" || a.type === "rag_pipeline").map((a) => ({ value: a.id, label: `${a.id} ${a.name}`, hint: a.classification }));
  const save = () => {
    if (!b.identity.trim()) return toast("Identity is required", "error");
    run(() => api.patch(`/agents/${g.id}`, { ...b, policyId: b.policyId || null }), { success: b.identity !== g.identity ? "Access updated — identity changed and must be re-verified" : "Access updated", onDone: onSaved });
  };
  return (
    <Drawer open onClose={onClose} title={`Edit access — ${g.name}`} subtitle="Changes are evented to NOVA and audited" width="max-w-3xl"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={pending} onClick={save}>Save</Button></>}>
      <Async state={assets}>{() => (
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Workload identity *" hint="Changing the identity resets verification" className="md:col-span-2">{(id) => <Input id={id} value={b.identity} onChange={(e) => setB((s) => ({ ...s, identity: e.target.value }))} maxLength={200} />}</Field>
          <Field label="Runtime policy" className="md:col-span-2">{(id) => <Select id={id} value={b.policyId} onChange={(e) => setB((s) => ({ ...s, policyId: e.target.value }))} placeholder="None (fail closed)" options={(policies.data?.items || []).map((p) => ({ value: p.id, label: `${p.id} — ${p.name}${p.status !== "active" ? ` (${p.status})` : ""}` }))} />}</Field>
          <div><div className="mb-1.5 text-xs font-medium text-fg-dim">Permissions</div><MultiCheck options={OPERATIONS.map((o) => ({ value: o, label: o }))} value={b.permissions} onChange={(v) => setB((s) => ({ ...s, permissions: v }))} /></div>
          <div><div className="mb-1.5 text-xs font-medium text-fg-dim">Approved tools</div><MultiCheck options={toolOpts} value={b.approvedTools} onChange={(v) => setB((s) => ({ ...s, approvedTools: v }))} /></div>
          <div className="md:col-span-2"><div className="mb-1.5 text-xs font-medium text-fg-dim">Authorized data</div><MultiCheck options={dataOpts} value={b.authorizedData} onChange={(v) => setB((s) => ({ ...s, authorizedData: v }))} /></div>
          <div className="md:col-span-2"><Notice>Editing grants does not change registry lineage relationships; manage those in the asset relationship explorer.</Notice></div>
        </div>
      )}</Async>
    </Drawer>
  );
}
