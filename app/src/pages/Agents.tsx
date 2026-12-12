import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus } from "lucide-react";
import { api } from "../lib/api";
import { useAction, useApi, toast } from "../lib/hooks";
import { useSession } from "../lib/session";
import { Async, Badge, Button, DataTable, Drawer, Field, Input, MultiCheck, Notice, PageHeader, ScoreBar, Select, Textarea, cx, type Column } from "../components/ui";

const OPERATIONS = ["read", "query", "summarize", "export", "write", "delete", "send_email", "fetch_url", "create_ticket", "comment", "admin"];
const ENVS = ["production", "staging", "development"];
const RISKS = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];

interface Trust { raw: number | null; effective: number | null; overridden: boolean; band: string; review: { id: string; scores: Record<string, number>; mandatoryFailures: string[]; reviewer: string; createdAt: string; notes: string } | null }
interface AgentRow {
  id: string; name: string; owner: string; purpose: string; environment: string; risk: string; status: string; identity: string; identityVerified: boolean; policyId: string | null;
  model: { id: string; name: string; approved: boolean } | null; application: { id: string; name: string } | null; trust: Trust;
  activity7d: { total: number; denied: number; approval: number };
}

function TrustCell({ trust }: { trust: Trust }) {
  return (
    <div className="flex flex-col gap-1">
      <ScoreBar value={trust.effective} />
      <div className="flex flex-wrap gap-1">
        <Badge>{trust.band.startsWith("UNTRUSTED") ? "UNTRUSTED" : trust.band}</Badge>
        {trust.overridden && <Badge tone="crit" title={`Raw score ${trust.raw} overridden to 0 by mandatory failures`}>OVERRIDDEN</Badge>}
      </div>
    </div>
  );
}

export default function Agents() {
  const { can } = useSession();
  const nav = useNavigate();
  const state = useApi<{ items: AgentRow[] }>("/agents");
  const [open, setOpen] = useState(false);
  const canWrite = can("agents:write");
  const columns: Column<AgentRow>[] = [
    { key: "id", header: "ID", render: (a) => <span className="font-mono text-xs text-cyan">{a.id}</span> },
    { key: "name", header: "Name", render: (a) => <div className="min-w-44"><div className="text-fg">{a.name}</div>{a.status !== "active" && <Badge className="mt-1">{a.status}</Badge>}</div> },
    { key: "owner", header: "Owner" },
    { key: "model", header: "Model", render: (a) => (a.model ? <div><div className="text-xs">{a.model.name}</div>{!a.model.approved && <Badge tone="warn">UNAPPROVED</Badge>}</div> : <span className="text-fg-muted">—</span>), search: (a) => a.model?.name || "", sort: (a) => a.model?.name || "" },
    { key: "application", header: "Application", render: (a) => <span className="text-xs text-fg-dim">{a.application?.name || "—"}</span>, search: (a) => a.application?.name || "", sort: (a) => a.application?.name || "" },
    { key: "environment", header: "Env", render: (a) => <span className="text-fg-dim">{a.environment}</span> },
    { key: "risk", header: "Risk", render: (a) => <Badge>{a.risk}</Badge>, sort: (a) => RISKS.indexOf(a.risk) },
    { key: "trust", header: "Trust", render: (a) => <TrustCell trust={a.trust} />, sort: (a) => a.trust.effective ?? -1, search: (a) => a.trust.band },
    { key: "identityVerified", header: "Identity", render: (a) => <Badge tone={a.identityVerified ? "ok" : "crit"} title={a.identity}>{a.identityVerified ? "VERIFIED" : "UNVERIFIED"}</Badge>, sort: (a) => (a.identityVerified ? 1 : 0) },
    { key: "policyId", header: "Policy", render: (a) => (a.policyId ? <span className="font-mono text-xs">{a.policyId}</span> : <Badge tone="crit" title="No policy bound — the gateway fails closed (DENY)">NONE</Badge>) },
    { key: "activity", header: "7d activity", render: (a) => <span className="whitespace-nowrap font-mono text-xs"><span title="Total decisions">{a.activity7d.total}</span> / <span className={cx(a.activity7d.denied > 0 && "text-crit")} title="Denied">{a.activity7d.denied} denied</span> / <span className={cx(a.activity7d.approval > 0 && "text-warn")} title="Approval required">{a.activity7d.approval} appr.</span></span>, sort: (a) => a.activity7d.total },
  ];
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="SENTINEL · AGENT SECURITY" title="Agent Security" description="Registered AI agents with their workload identity, granted permissions, bound runtime policy and trust score."
        actions={<Button variant="primary" icon={<Plus className="size-4" />} disabled={!canWrite} title={canWrite ? undefined : "Requires agents:write permission"} onClick={() => setOpen(true)}>Register agent</Button>} />
      <Notice>
        Trust score = weighted average of the latest review's five dimension scores (identity, privileges, data access, runtime, auditability) using the weights configured in Settings.
        Any mandatory failure overrides the score to 0 (UNTRUSTED). Bands: ≥80 TRUSTED, ≥60 CONDITIONAL, otherwise UNTRUSTED.
      </Notice>
      <Async state={state}>{(d) => <DataTable rows={d.items} columns={columns} rowKey={(a) => a.id} onRowClick={(a) => nav(`/agents/${a.id}`)} initialSort={{ key: "id", dir: "asc" }} empty="No agents registered" />}</Async>
      {open && <AgentForm onClose={() => setOpen(false)} onSaved={(id) => { setOpen(false); state.reload(); nav(`/agents/${id}`); }} />}
    </div>
  );
}

interface AssetLite { id: string; name: string; type: string; classification: string; approved: boolean; status: string }
function AgentForm({ onClose, onSaved }: { onClose: () => void; onSaved: (id: string) => void }) {
  const assets = useApi<{ items: AssetLite[] }>("/assets");
  const policies = useApi<{ items: { id: string; name: string; status: string }[] }>("/policies");
  const { pending, run } = useAction();
  const [b, setB] = useState({ name: "", owner: "", purpose: "", applicationId: "", modelId: "", identity: "", permissions: ["read"] as string[], approvedTools: [] as string[], authorizedData: [] as string[], policyId: "", environment: "development", businessUnit: "", risk: "MEDIUM" });
  const set = (k: keyof typeof b) => (e: { target: { value: string } }) => setB((s) => ({ ...s, [k]: e.target.value }));
  const list = assets.data?.items || [];
  const of = (...types: string[]) => list.filter((a) => types.includes(a.type));
  const save = () => {
    const missing = (["name", "owner", "purpose", "identity", "businessUnit"] as const).filter((k) => !b[k].trim());
    if (missing.length) return toast(`Required: ${missing.join(", ")}`, "error");
    run(() => api.post<{ id: string }>("/agents", { ...b, applicationId: b.applicationId || null, modelId: b.modelId || null, policyId: b.policyId || null }), { success: (r) => `Agent ${r.id} registered — identity must be verified before use`, onDone: (r) => onSaved(r.id) });
  };
  return (
    <Drawer open onClose={onClose} title="Register agent" subtitle="Creates the agent, its registry asset and lineage relationships" width="max-w-3xl"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={pending} onClick={save}>Register agent</Button></>}>
      <Async state={assets}>{() => (
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Name *">{(id) => <Input id={id} value={b.name} onChange={set("name")} maxLength={200} />}</Field>
          <Field label="Owner *">{(id) => <Input id={id} value={b.owner} onChange={set("owner")} maxLength={100} />}</Field>
          <Field label="Purpose *" className="md:col-span-2">{(id) => <Textarea id={id} value={b.purpose} onChange={set("purpose")} maxLength={500} className="min-h-16 font-sans" />}</Field>
          <Field label="Application">{(id) => <Select id={id} value={b.applicationId} onChange={set("applicationId")} placeholder="None" options={of("application").map((a) => ({ value: a.id, label: `${a.id} — ${a.name}` }))} />}</Field>
          <Field label="Model">{(id) => <Select id={id} value={b.modelId} onChange={set("modelId")} placeholder="None" options={of("model").map((a) => ({ value: a.id, label: `${a.id} — ${a.name}${a.approved ? "" : " (unapproved)"}` }))} />}</Field>
          <Field label="Workload identity *" hint="e.g. svc-name@entra, svc-name@aws-iam or github-app:name" className="md:col-span-2">{(id) => <Input id={id} value={b.identity} onChange={set("identity")} maxLength={200} />}</Field>
          <Field label="Environment *">{(id) => <Select id={id} value={b.environment} onChange={set("environment")} options={ENVS} />}</Field>
          <Field label="Business unit *">{(id) => <Input id={id} value={b.businessUnit} onChange={set("businessUnit")} maxLength={100} />}</Field>
          <Field label="Risk">{(id) => <Select id={id} value={b.risk} onChange={set("risk")} options={RISKS} />}</Field>
          <Field label="Runtime policy" hint="Without a policy the gateway denies every request (fail closed)">{(id) => <Select id={id} value={b.policyId} onChange={set("policyId")} placeholder="None" options={(policies.data?.items || []).map((p) => ({ value: p.id, label: `${p.id} — ${p.name}${p.status !== "active" ? ` (${p.status})` : ""}` }))} />}</Field>
          <div><div className="mb-1.5 text-xs font-medium text-fg-dim">Permissions (operations)</div><MultiCheck options={OPERATIONS.map((o) => ({ value: o, label: o }))} value={b.permissions} onChange={(v) => setB((s) => ({ ...s, permissions: v }))} /></div>
          <div><div className="mb-1.5 text-xs font-medium text-fg-dim">Approved tools</div><MultiCheck options={of("tool").map((a) => ({ value: a.id, label: `${a.id} ${a.name}` }))} value={b.approvedTools} onChange={(v) => setB((s) => ({ ...s, approvedTools: v }))} /></div>
          <div className="md:col-span-2"><div className="mb-1.5 text-xs font-medium text-fg-dim">Authorized data (least privilege — RESTRICTED sources should rarely be granted)</div>
            <MultiCheck options={of("data_source", "rag_pipeline").map((a) => ({ value: a.id, label: `${a.id} ${a.name}`, hint: a.classification }))} value={b.authorizedData} onChange={(v) => setB((s) => ({ ...s, authorizedData: v }))} /></div>
        </div>
      )}</Async>
    </Drawer>
  );
}
