import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download, Pencil } from "lucide-react";
import { api, qs } from "../lib/api";
import { useAction, useApi } from "../lib/hooks";
import { useSession } from "../lib/session";
import { fmtDateTime } from "../lib/format";
import { toCsv, download } from "../lib/export";
import { Async, Badge, Button, Card, DataTable, Drawer, Field, Input, KV, MultiCheck, Notice, PageHeader, Select, Tabs, Toggle, type Column } from "../components/ui";
import { useInspector } from "../components/Inspector";
import { FRAMEWORKS } from "../../../shared/catalog";

type Control = {
  id: string; framework: string; ref: string; title: string; description: string; owner: string | null; status: string; mappingStatus: string;
  applicable: boolean; assetIds: string[]; lastAssessedAt: string | null; evidenceCount: number; openFindings: number; risks: string[];
};
const STATUSES = ["implemented", "partially_implemented", "not_implemented", "not_assessed"];
const MAPPINGS = ["VERIFIED", "PROPOSED", "NOT ASSESSED"];

export default function Controls() {
  const [params, setParams] = useSearchParams();
  const framework = params.get("framework") || "";
  const state = useApi<{ items: Control[] }>(`/controls${qs({ framework })}`);
  const { can } = useSession();
  const canWrite = can("governance:write");
  const inspect = useInspector();
  const [status, setStatus] = useState("");
  const [mapping, setMapping] = useState("");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Control | null>(null);

  const setFramework = (fw: string) => { const p = new URLSearchParams(params); if (fw) p.set("framework", fw); else p.delete("framework"); setParams(p, { replace: true }); };
  const s = q.trim().toLowerCase();
  const rows = (state.data?.items ?? []).filter((c) => (!status || c.status === status) && (!mapping || c.mappingStatus === mapping) && (!s || [c.id, c.ref, c.title, c.owner || "", c.description].some((v) => v.toLowerCase().includes(s))));
  const fwName = (k: string) => FRAMEWORKS.find((f) => f.key === k)?.name || k;

  const exportCsv = () => download(`controls-${framework || "all"}-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(
    ["Control ID", "Framework", "Ref", "Title", "Owner", "Status", "Mapping status", "Applicable", "Evidence", "Open findings", "Linked assets", "Last assessed"],
    rows.map((c) => [c.id, c.framework, c.ref, c.title, c.owner || "", c.status, c.mappingStatus, c.applicable ? "yes" : "no", c.evidenceCount, c.openFindings, (c.assetIds || []).length, c.lastAssessedAt || ""]),
  ), "text/csv;charset=utf-8");

  const columns: Column<Control>[] = [
    { key: "id", header: "Control ID", render: (c) => <span className="whitespace-nowrap font-mono text-xs text-cyan">{c.id}</span> },
    { key: "framework", header: "Framework", render: (c) => <span className="whitespace-nowrap font-mono text-[11px] text-fg-dim" title={fwName(c.framework)}>{c.framework}</span> },
    { key: "ref", header: "Ref", render: (c) => <span className="whitespace-nowrap font-mono text-xs">{c.ref}</span> },
    { key: "title", header: "Title", render: (c) => <div className="max-w-sm text-fg">{c.title}</div> },
    { key: "owner", header: "Owner", render: (c) => c.owner || <span className="text-fg-muted">Unassigned</span> },
    { key: "status", header: "Status", render: (c) => <Badge>{c.status}</Badge> },
    { key: "mappingStatus", header: "Mapping", render: (c) => <Badge>{c.mappingStatus}</Badge> },
    { key: "applicable", header: "Applicable", sort: (c) => (c.applicable ? 1 : 0), render: (c) => <Badge tone={c.applicable ? "ok" : "neutral"}>{c.applicable ? "Yes" : "No"}</Badge> },
    { key: "evidenceCount", header: "Evidence", className: "text-right", render: (c) => <span className="font-mono tabular-nums">{c.evidenceCount}</span> },
    { key: "openFindings", header: "Open findings", className: "text-right", render: (c) => <span className={c.openFindings ? "font-mono tabular-nums text-amber-300" : "font-mono tabular-nums text-fg-muted"}>{c.openFindings}</span> },
    { key: "assets", header: "Assets", className: "text-right", sort: (c) => (c.assetIds || []).length, render: (c) => <span className="font-mono tabular-nums">{(c.assetIds || []).length}</span> },
    { key: "actions", header: "", render: (c) => <Button size="sm" variant="ghost" aria-label={`Edit control ${c.id}`} title={canWrite ? "Edit control" : "Requires governance:write permission"} disabled={!canWrite} onClick={(e) => { e.stopPropagation(); setEditing(c); }} icon={<Pencil className="size-3.5" />} /> },
  ];

  return (
    <div>
      <PageHeader eyebrow="ACCORD" title="Control Library" description="Controls mapped from AI and security frameworks with implementation status, mapping confidence, evidence and open findings."
        actions={<Button icon={<Download className="size-4" />} onClick={exportCsv} disabled={!rows.length}>Export CSV</Button>} />
      <div className="mb-4">
        <Notice>Mapping status: <strong>VERIFIED</strong> — reviewed by an accountable owner; <strong>PROPOSED</strong> — suggested mapping awaiting review; <strong>NOT ASSESSED</strong> — no review yet. Evidence supports but does not by itself prove compliance.</Notice>
      </div>
      <Tabs tabs={[{ id: "", label: "All" }, ...FRAMEWORKS.map((f) => ({ id: f.key, label: f.key }))]} value={framework} onChange={setFramework} />
      <Card>
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <Field label="Search" className="min-w-56 flex-1 md:max-w-xs">{(id) => <Input id={id} value={q} placeholder="ID, ref, title, owner…" onChange={(e) => setQ(e.target.value)} />}</Field>
          <Field label="Implementation status" className="w-52">{(id) => <Select id={id} value={status} onChange={(e) => setStatus(e.target.value)} placeholder="All statuses" options={STATUSES} />}</Field>
          <Field label="Mapping status" className="w-44">{(id) => <Select id={id} value={mapping} onChange={(e) => setMapping(e.target.value)} placeholder="All mappings" options={MAPPINGS} />}</Field>
          {framework && <span className="pb-2 text-xs text-fg-muted">{fwName(framework)}</span>}
        </div>
        <Async state={state}>
          {() => <DataTable rows={rows} columns={columns} rowKey={(c) => c.id} searchable={false} onRowClick={(c) => inspect("control", c.id)} empty="No controls match the filters" pageSize={20} toolbar={<span className="text-xs text-fg-muted">Select a row to inspect evidence, findings and risks.</span>} />}
        </Async>
      </Card>
      {editing && <ControlDrawer control={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); state.reload(); }} />}
    </div>
  );
}

function ControlDrawer({ control, onClose, onSaved }: { control: Control; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ status: control.status, mappingStatus: control.mappingStatus, owner: control.owner || "", applicable: control.applicable, assetIds: control.assetIds || [] });
  const assets = useApi<{ items: { id: string; name: string; type: string }[] }>("/assets");
  const { pending, run } = useAction();
  const save = () => run(() => api.patch(`/controls/${encodeURIComponent(control.id)}`, { ...f, owner: f.owner.trim() }), { success: `Control ${control.id} updated`, onDone: onSaved });
  return (
    <Drawer open onClose={onClose} title={`Edit ${control.id}`} subtitle={`${control.ref} — ${control.title}`}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={pending} onClick={save}>Save control</Button></>}>
      <div className="space-y-4">
        {control.description && <p className="text-sm text-fg-dim">{control.description}</p>}
        <KV rows={[["Framework", control.framework], ["Evidence records", control.evidenceCount], ["Open findings", control.openFindings], ["Last assessed", fmtDateTime(control.lastAssessedAt)]]} />
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Implementation status">{(id) => <Select id={id} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} options={STATUSES} />}</Field>
          <Field label="Mapping status" hint="Set VERIFIED only after an accountable reviewer confirms the mapping.">{(id) => <Select id={id} value={f.mappingStatus} onChange={(e) => setF({ ...f, mappingStatus: e.target.value })} options={MAPPINGS} />}</Field>
        </div>
        <Field label="Owner">{(id) => <Input id={id} value={f.owner} maxLength={100} onChange={(e) => setF({ ...f, owner: e.target.value })} />}</Field>
        <div className="flex items-center justify-between rounded-md border border-line p-3">
          <div><div className="text-sm text-fg">Applicable</div><div className="text-[11px] text-fg-muted">Out-of-scope controls are excluded from coverage KPIs.</div></div>
          <Toggle checked={f.applicable} label="Control applicable" onChange={(v) => setF({ ...f, applicable: v })} />
        </div>
        <div>
          <div className="mb-1.5 text-xs font-medium text-fg-dim">Linked assets ({f.assetIds.length})</div>
          <Async state={assets}>{(d) => <MultiCheck options={d.items.map((a) => ({ value: a.id, label: a.name, hint: a.type }))} value={f.assetIds} onChange={(v) => setF({ ...f, assetIds: v })} />}</Async>
        </div>
        <Notice>Saving records the change in the audit log and emits an ACCORD control.assessed event.</Notice>
      </div>
    </Drawer>
  );
}
