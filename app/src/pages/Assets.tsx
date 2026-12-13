import { useMemo, useState } from "react";
import { Download, Pencil, Plus, Power, Radar } from "lucide-react";
import { api, qs } from "../lib/api";
import { useAction, useApi, toast } from "../lib/hooks";
import { useSession } from "../lib/session";
import { fmtDate, TYPE_LABEL } from "../lib/format";
import { toCsv, download } from "../lib/export";
import { Ref, useInspector } from "../components/Inspector";
import { Async, Badge, Button, Card, DataTable, Drawer, Empty, Field, Input, Modal, Notice, PageHeader, ScoreBar, Select, SimBadge, Tabs, Toggle, cx, type Column } from "../components/ui";

const ASSET_TYPES = ["model", "application", "agent", "rag_pipeline", "endpoint", "tool", "data_source", "service_account"];
const ENVS = ["production", "staging", "development"];
const CLASSES = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"];
const RISKS = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];
const typeOpts = ASSET_TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] || t }));

interface Asset {
  id: string; name: string; type: string; provider: string; platform: string; version: string; environment: string; owner: string; businessUnit: string;
  classification: string; risk: string; status: string; approved: boolean; lastAssessmentAt: string | null; policyIds: string[]; attributes: Record<string, any>;
  source: string; demo: boolean; postureScore: number | null; openFindings: number;
}

export default function Assets() {
  const [tab, setTab] = useState("inventory");
  return (
    <div>
      <PageHeader eyebrow="ASSET REGISTRY" title="AI Asset Inventory" description="Every model, application, agent, RAG pipeline, endpoint, tool, data source and service account in scope — with posture, ownership, classification and policy coverage." />
      <Tabs tabs={[{ id: "inventory", label: "Inventory" }, { id: "graph", label: "Relationship explorer" }]} value={tab} onChange={setTab} />
      {tab === "inventory" ? <Inventory /> : <Explorer />}
    </div>
  );
}

// ---------------- Inventory ----------------
function Inventory() {
  const { can } = useSession();
  const inspect = useInspector();
  const [f, setF] = useState({ type: "", environment: "", status: "", risk: "", platform: "", classification: "", q: "" });
  const state = useApi<{ items: Asset[]; total: number }>(`/assets${qs(f)}`);
  const all = useApi<{ items: Asset[] }>("/assets");
  const platforms = useMemo(() => [...new Set((all.data?.items || []).map((a) => a.platform))].sort(), [all.data]);
  const { pending, run } = useAction();
  const [editing, setEditing] = useState<Asset | "new" | null>(null);
  const [confirm, setConfirm] = useState<Asset | null>(null);
  const canWrite = can("assets:write");
  const noWrite = canWrite ? undefined : "Requires assets:write permission";
  const reload = () => { state.reload(); all.reload(); };
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));

  const exportCsv = (rows: Asset[]) => {
    download(`asset-inventory-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(
      ["ID", "Name", "Type", "Provider", "Platform", "Version", "Environment", "Owner", "Business unit", "Classification", "Risk", "Status", "Approved", "Posture score", "Open findings", "Last assessment", "Policies", "Source"],
      rows.map((a) => [a.id, a.name, a.type, a.provider, a.platform, a.version, a.environment, a.owner, a.businessUnit, a.classification, a.risk, a.status, a.approved ? "yes" : "no", a.postureScore ?? "", a.openFindings, a.lastAssessmentAt || "", (a.policyIds || []).join(" "), a.source]),
    ), "text/csv;charset=utf-8");
  };

  const columns: Column<Asset>[] = [
    { key: "id", header: "ID", render: (a) => <span className="font-mono text-xs text-cyan">{a.id}</span> },
    { key: "name", header: "Name", render: (a) => <div className="min-w-48"><div className="text-fg">{a.name}</div>{!a.approved && <Badge tone="warn" className="mt-1">UNAPPROVED</Badge>}</div> },
    { key: "type", header: "Type", render: (a) => <span className="text-fg-dim">{TYPE_LABEL[a.type] || a.type}</span> },
    { key: "provider", header: "Provider", render: (a) => <div><div>{a.provider}</div><div className="text-[11px] text-fg-muted">{a.platform}</div></div>, search: (a) => `${a.provider} ${a.platform}` },
    { key: "version", header: "Version", render: (a) => <span className="font-mono text-xs">{a.version}</span> },
    { key: "environment", header: "Env", render: (a) => <span className="text-fg-dim">{a.environment}</span> },
    { key: "owner", header: "Owner" },
    { key: "classification", header: "Class", render: (a) => <Badge>{a.classification}</Badge> },
    { key: "risk", header: "Risk", render: (a) => <Badge>{a.risk}</Badge>, sort: (a) => RISKS.indexOf(a.risk) },
    { key: "status", header: "Status", render: (a) => <Badge>{a.status}</Badge> },
    { key: "postureScore", header: "Posture", render: (a) => <ScoreBar value={a.postureScore} />, sort: (a) => a.postureScore ?? -1 },
    { key: "openFindings", header: "Findings", render: (a) => <span className={cx("font-mono", a.openFindings ? "text-warn" : "text-fg-muted")}>{a.openFindings}</span>, sort: (a) => a.openFindings },
    { key: "lastAssessmentAt", header: "Last assessed", render: (a) => <span className="whitespace-nowrap text-xs text-fg-dim">{fmtDate(a.lastAssessmentAt)}</span>, sort: (a) => a.lastAssessmentAt || "" },
    { key: "policyIds", header: "Policies", render: (a) => (a.policyIds?.length ? <div className="flex flex-wrap gap-1">{a.policyIds.map((p) => <Ref key={p} type="policy" id={p} />)}</div> : <span className="text-fg-muted">—</span>), search: (a) => (a.policyIds || []).join(" ") },
    { key: "source", header: "Source", render: (a) => (a.source === "demo-discovery" ? <SimBadge label="DEMO DISCOVERY" /> : <span className="text-xs text-fg-dim">{a.source}</span>) },
    {
      key: "actions", header: "Actions", render: (a) => (
        <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
          <Button size="sm" variant="ghost" aria-label={`Edit ${a.name}`} title={noWrite || "Edit asset"} disabled={!canWrite} onClick={() => setEditing(a)} icon={<Pencil className="size-3.5" />} />
          <Button size="sm" variant="ghost" aria-label={`${a.status === "active" ? "Deactivate" : "Activate"} ${a.name}`} title={noWrite || (a.status === "active" ? "Deactivate" : "Activate")} disabled={!canWrite} onClick={() => setConfirm(a)} icon={<Power className={cx("size-3.5", a.status === "active" ? "text-crit" : "text-ok")} />} />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <Card bodyClass="p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          <Field label="Type">{(id) => <Select id={id} value={f.type} onChange={set("type")} options={typeOpts} placeholder="All types" />}</Field>
          <Field label="Environment">{(id) => <Select id={id} value={f.environment} onChange={set("environment")} options={ENVS} placeholder="All" />}</Field>
          <Field label="Status">{(id) => <Select id={id} value={f.status} onChange={set("status")} options={["active", "inactive"]} placeholder="All" />}</Field>
          <Field label="Risk">{(id) => <Select id={id} value={f.risk} onChange={set("risk")} options={RISKS} placeholder="All" />}</Field>
          <Field label="Platform">{(id) => <Select id={id} value={f.platform} onChange={set("platform")} options={platforms} placeholder="All" />}</Field>
          <Field label="Classification">{(id) => <Select id={id} value={f.classification} onChange={set("classification")} options={CLASSES} placeholder="All" />}</Field>
          <Field label="Server search">{(id) => <Input id={id} value={f.q} onChange={set("q")} placeholder="ID, name, owner…" />}</Field>
        </div>
      </Card>
      <Async state={state}>
        {(d) => (
          <DataTable
            rows={d.items}
            columns={columns}
            rowKey={(a) => a.id}
            onRowClick={(a) => inspect("asset", a.id)}
            initialSort={{ key: "id", dir: "asc" }}
            empty="No assets match these filters"
            toolbar={
              <>
                <Button size="sm" variant="primary" icon={<Plus className="size-4" />} disabled={!canWrite} title={noWrite} onClick={() => setEditing("new")}>Register asset</Button>
                <Button size="sm" icon={<Radar className="size-4" />} disabled={!canWrite} title={noWrite || "Adds synthetic assets only"} loading={pending} onClick={() => run(() => api.post<{ message: string }>("/assets/discover"), { success: (r) => r.message, onDone: reload })}>Run DEMO discovery</Button>
                <Button size="sm" icon={<Download className="size-4" />} onClick={() => exportCsv(d.items)} disabled={!d.items.length}>Export CSV</Button>
              </>
            }
          />
        )}
      </Async>
      {editing && <AssetForm asset={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
      <Modal open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.status === "active" ? "Deactivate asset" : "Activate asset"}
        footer={<><Button variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
          <Button variant={confirm?.status === "active" ? "danger" : "primary"} loading={pending} onClick={() => confirm && run(() => api.post(`/assets/${confirm.id}/${confirm.status === "active" ? "deactivate" : "activate"}`), { success: `${confirm.name} ${confirm.status === "active" ? "deactivated" : "activated"}`, onDone: () => { setConfirm(null); reload(); } })}>
            {confirm?.status === "active" ? "Deactivate" : "Activate"}</Button></>}>
        {confirm && <p className="text-sm text-fg-dim">{confirm.status === "active"
          ? <>Deactivate <strong className="text-fg">{confirm.name}</strong> ({confirm.id})? {confirm.type === "agent" ? "The agent will fail SENTINEL identity verification (fail closed) until reactivated." : "It will be marked inactive in the registry."} The change is recorded as an event and in the audit log.</>
          : <>Reactivate <strong className="text-fg">{confirm.name}</strong> ({confirm.id})? The change is recorded as an event and in the audit log.</>}</p>}
      </Modal>
    </div>
  );
}

function AssetForm({ asset, onClose, onSaved }: { asset: Asset | null; onClose: () => void; onSaved: () => void }) {
  const policies = useApi<{ items: { id: string; name: string }[] }>("/policies");
  const { pending, run } = useAction();
  const [b, setB] = useState({
    name: asset?.name || "", type: asset?.type || "model", provider: asset?.provider || "", platform: asset?.platform || "", version: asset?.version || "1.0",
    environment: asset?.environment || "production", owner: asset?.owner || "", businessUnit: asset?.businessUnit || "", classification: asset?.classification || "INTERNAL",
    risk: asset?.risk || "MEDIUM", approved: asset?.approved ?? true, policyIds: asset?.policyIds || [],
  });
  const attrs0 = asset?.attributes || {};
  const [attr, setAttr] = useState({ public: !!attrs0.public, auth: String(attrs0.auth ?? "oidc"), logging: attrs0.logging ?? true });
  const set = (k: keyof typeof b) => (e: { target: { value: string } }) => setB((s) => ({ ...s, [k]: e.target.value }));
  const missing = (["name", "provider", "platform", "owner", "businessUnit"] as const).filter((k) => !String(b[k]).trim());
  const save = () => {
    if (missing.length) { toast(`Required: ${missing.join(", ")}`, "error"); return; }
    const attributes = b.type === "endpoint" ? { ...attrs0, public: attr.public, auth: attr.auth, logging: attr.logging } : attrs0;
    const body = { ...b, attributes };
    if (asset) {
      const { type: _t, ...patch } = body; void _t;
      run(() => api.patch(`/assets/${asset.id}`, patch), { success: "Asset updated", onDone: onSaved });
    } else run(() => api.post<{ id: string }>("/assets", body), { success: (r) => `Asset ${r.id} registered`, onDone: onSaved });
  };
  return (
    <Drawer open onClose={onClose} title={asset ? `Edit ${asset.id}` : "Register asset"} subtitle={asset ? asset.name : "Adds an asset to the AI inventory (manual source)"}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={pending} onClick={save}>{asset ? "Save changes" : "Register"}</Button></>}>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Name *" className="md:col-span-2">{(id) => <Input id={id} value={b.name} onChange={set("name")} maxLength={200} required />}</Field>
        <Field label="Type *" hint={asset ? "Type cannot be changed after registration" : undefined}>{(id) => <Select id={id} value={b.type} onChange={set("type")} options={typeOpts} disabled={!!asset} />}</Field>
        <Field label="Version">{(id) => <Input id={id} value={b.version} onChange={set("version")} maxLength={50} />}</Field>
        <Field label="Provider *">{(id) => <Input id={id} value={b.provider} onChange={set("provider")} placeholder="e.g. Anthropic, Microsoft, Internal" maxLength={100} />}</Field>
        <Field label="Platform *">{(id) => <Input id={id} value={b.platform} onChange={set("platform")} placeholder="e.g. AWS Bedrock, Azure AI" maxLength={100} />}</Field>
        <Field label="Environment *">{(id) => <Select id={id} value={b.environment} onChange={set("environment")} options={ENVS} />}</Field>
        <Field label="Owner *">{(id) => <Input id={id} value={b.owner} onChange={set("owner")} maxLength={100} />}</Field>
        <Field label="Business unit *">{(id) => <Input id={id} value={b.businessUnit} onChange={set("businessUnit")} maxLength={100} />}</Field>
        <Field label="Classification *">{(id) => <Select id={id} value={b.classification} onChange={set("classification")} options={CLASSES} />}</Field>
        <Field label="Risk *">{(id) => <Select id={id} value={b.risk} onChange={set("risk")} options={RISKS} />}</Field>
        <div className="flex items-center gap-3 self-end pb-2"><Toggle checked={b.approved} onChange={(v) => setB((s) => ({ ...s, approved: v }))} label="Approved for use" /><span className="text-sm text-fg-dim">Approved for use</span></div>
        <div className="md:col-span-2">
          <div className="mb-1.5 text-xs font-medium text-fg-dim">Policies</div>
          <Async state={policies}>{(d) => d.items.length ? (
            <div className="flex max-h-40 flex-col gap-1 overflow-auto rounded-md border border-line-strong bg-ink-850 p-2">
              {d.items.map((p) => (
                <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-ink-700">
                  <input type="checkbox" className="accent-cyan" checked={b.policyIds.includes(p.id)} onChange={(e) => setB((s) => ({ ...s, policyIds: e.target.checked ? [...s.policyIds, p.id] : s.policyIds.filter((x) => x !== p.id) }))} />
                  <span className="font-mono text-xs text-cyan">{p.id}</span><span>{p.name}</span>
                </label>
              ))}
            </div>) : <Empty title="No policies defined" />}</Async>
        </div>
        {b.type === "endpoint" && (
          <fieldset className="rounded-md border border-line p-3 md:col-span-2">
            <legend className="px-1 text-xs font-medium text-fg-dim">Endpoint attributes (used by posture checks)</legend>
            <div className="grid gap-3 md:grid-cols-3">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-cyan" checked={attr.public} onChange={(e) => setAttr((s) => ({ ...s, public: e.target.checked }))} />Publicly reachable</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-cyan" checked={attr.logging} onChange={(e) => setAttr((s) => ({ ...s, logging: e.target.checked }))} />Request logging enabled</label>
              <Field label="Authentication">{(id) => <Select id={id} value={attr.auth} onChange={(e) => setAttr((s) => ({ ...s, auth: e.target.value }))} options={[{ value: "oidc", label: "OIDC" }, { value: "api_key", label: "API key" }, { value: "mtls", label: "mTLS" }, { value: "none", label: "None" }]} />}</Field>
            </div>
          </fieldset>
        )}
      </div>
    </Drawer>
  );
}

// ---------------- Relationship explorer ----------------
interface GNode { id: string; name: string; type: string; risk: string; status: string; classification: string }
interface GEdge { id: number; sourceId: string; targetId: string; kind: string }
const COLS: { key: string; label: string; types: string[] }[] = [
  { key: "app", label: "Application", types: ["application"] },
  { key: "agent", label: "Agent", types: ["agent", "service_account"] },
  { key: "model", label: "Model", types: ["model"] },
  { key: "tool", label: "Tool / RAG pipeline", types: ["tool", "rag_pipeline"] },
  { key: "data", label: "Data Source", types: ["data_source"] },
];
const LINEAGE_KINDS = ["uses_agent", "invokes_model", "calls_tool", "reads", "retrieves", "indexes", "authenticates_as"];

function Explorer() {
  const state = useApi<{ nodes: GNode[]; edges: GEdge[] }>("/graph");
  return <Async state={state}>{(g) => <Lineage g={g} />}</Async>;
}

function Lineage({ g }: { g: { nodes: GNode[]; edges: GEdge[] } }) {
  const inspect = useInspector();
  const apps = g.nodes.filter((n) => n.type === "application");
  const [appId, setAppId] = useState(apps[0]?.id || "");
  const [sel, setSel] = useState<string | null>(null);
  const byId = useMemo(() => new Map(g.nodes.map((n) => [n.id, n])), [g.nodes]);
  const edges = useMemo(() => g.edges.filter((e) => LINEAGE_KINDS.includes(e.kind)), [g.edges]);

  // Downstream traversal from the selected application.
  const { members, used } = useMemo(() => {
    const members = new Set<string>(appId ? [appId] : []);
    const used: GEdge[] = [];
    const queue = [...members];
    while (queue.length) {
      const cur = queue.shift()!;
      for (const e of edges) if (e.sourceId === cur) {
        used.push(e);
        if (!members.has(e.targetId)) { members.add(e.targetId); queue.push(e.targetId); }
      }
    }
    return { members, used };
  }, [appId, edges]);

  // Path highlight: everything upstream and downstream of the selected node within this lineage.
  const path = useMemo(() => {
    if (!sel) return null;
    const p = new Set<string>([sel]);
    const walk = (dir: "down" | "up") => {
      const q = [sel];
      while (q.length) {
        const cur = q.shift()!;
        for (const e of used) {
          const [from, to] = dir === "down" ? [e.sourceId, e.targetId] : [e.targetId, e.sourceId];
          if (from === cur && !p.has(to)) { p.add(to); q.push(to); }
        }
      }
    };
    walk("down"); walk("up");
    return p;
  }, [sel, used]);

  const edgesIn = (id: string) => used.filter((e) => e.targetId === id);
  const edgesOut = (id: string) => used.filter((e) => e.sourceId === id);

  if (!apps.length) return <Empty title="No applications registered" />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Application" className="min-w-72">{(id) => <Select id={id} value={appId} onChange={(e) => { setAppId(e.target.value); setSel(null); }} options={apps.map((a) => ({ value: a.id, label: `${a.id} — ${a.name}` }))} />}</Field>
        {sel && <Button size="sm" variant="ghost" onClick={() => setSel(null)}>Clear highlight</Button>}
        <p className="text-xs text-fg-muted">Select a card to highlight its path; use “Inspect” to open the asset record. Edge kinds are shown on each card.</p>
      </div>
      <div className="grid gap-3 lg:grid-cols-5">
        {COLS.map((c) => {
          const nodes = [...members].map((id) => byId.get(id)).filter((n): n is GNode => !!n && c.types.includes(n.type)).sort((a, b) => a.id.localeCompare(b.id));
          return (
            <section key={c.key} aria-label={c.label} className="rounded-lg border border-line bg-ink-850/60 p-2">
              <h3 className="label mb-2 px-1">{c.label} <span className="text-fg-muted">({nodes.length})</span></h3>
              <div className="space-y-2">
                {!nodes.length && <p className="px-1 py-4 text-center text-xs text-fg-muted">None linked</p>}
                {nodes.map((n) => {
                  const on = path ? path.has(n.id) : true;
                  return (
                    <div key={n.id} className={cx("rounded-md border p-2.5 transition", sel === n.id ? "border-cyan bg-cyan/10" : path && on ? "border-cyan/50 bg-ink-750" : "border-line-strong bg-ink-800", !on && "opacity-35")}>
                      <button type="button" className="block w-full text-left" aria-pressed={sel === n.id} onClick={() => setSel(sel === n.id ? null : n.id)}>
                        <div className="font-mono text-[11px] text-cyan">{n.id}</div>
                        <div className="text-sm leading-snug text-fg">{n.name}</div>
                        <div className="mt-1.5 flex flex-wrap gap-1"><Badge>{n.classification}</Badge><Badge>{n.risk}</Badge>{n.status !== "active" && <Badge>{n.status}</Badge>}{n.type !== c.types[0] && <Badge tone="neutral">{TYPE_LABEL[n.type]}</Badge>}</div>
                      </button>
                      {(edgesIn(n.id).length > 0 || edgesOut(n.id).length > 0) && (
                        <ul className="mt-2 space-y-0.5 border-t border-line pt-1.5 font-mono text-[10.5px] text-fg-muted">
                          {edgesIn(n.id).map((e) => <li key={`i${e.id}`}>← <span className="text-fg-dim">{e.kind}</span> {e.sourceId}</li>)}
                          {edgesOut(n.id).map((e) => <li key={`o${e.id}`}>→ <span className="text-fg-dim">{e.kind}</span> {e.targetId}</li>)}
                        </ul>
                      )}
                      <button type="button" className="link mt-1.5 text-[11px]" onClick={() => inspect("asset", n.id)}>Inspect</button>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      <Notice>Lineage is computed by traversing registry relationships ({LINEAGE_KINDS.join(", ")}) downstream from the selected application. Data reached only through a tool or RAG pipeline indicates indirect access that SENTINEL must still authorize per request.</Notice>
    </div>
  );
}
