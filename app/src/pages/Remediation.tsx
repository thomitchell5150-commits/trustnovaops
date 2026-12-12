import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { api } from "../lib/api";
import { useAction, useApi } from "../lib/hooks";
import { useSession } from "../lib/session";
import { fmtDate } from "../lib/format";
import { Ref } from "../components/Inspector";
import { Async, Badge, Button, Card, DataTable, Drawer, Empty, Field, Input, KPI, PageHeader, Select, Spinner, ErrorState, type Column } from "../components/ui";

const STATUSES = ["open", "in_progress", "done", "wont_fix"];
const isOpen = (r: any) => r.status === "open" || r.status === "in_progress";
const overdue = (r: any) => isOpen(r) && r.dueAt && new Date(String(r.dueAt).replace(" ", "T")).getTime() < Date.now();

export default function Remediation() {
  const { can } = useSession();
  const canWrite = can("remediation:write");
  const why = "Requires remediation:write";
  const state = useApi<{ items: any[] }>("/remediations");
  const act = useAction();
  const [open, setOpen] = useState(false);

  const update = (r: any, body: Record<string, unknown>, msg: string) =>
    act.run(() => api.patch(`/remediations/${r.id}`, body), { success: msg, onDone: (u: any) => state.setData((d) => d ? { ...d, items: d.items.map((x) => (x.id === r.id ? { ...x, ...u, finding: x.finding } : x)) } : d) });

  const kpi = useMemo(() => {
    const it = state.data?.items || [];
    return { open: it.filter(isOpen).length, overdue: it.filter(overdue).length, done: it.filter((r) => r.status === "done").length };
  }, [state.data]);

  const columns: Column<any>[] = [
    { key: "id", header: "ID", className: "font-mono text-[11px] text-cyan" },
    { key: "title", header: "Task", className: "min-w-64 text-fg" },
    {
      key: "finding", header: "Source", sort: (r) => r.findingId || r.investigationId || "", search: (r) => `${r.findingId || ""} ${r.finding?.title || ""} ${r.investigationId || ""}`,
      render: (r) => (
        <div className="flex flex-col items-start gap-1">
          {r.findingId && <span className="flex items-center gap-1.5"><Ref type="finding" id={r.findingId} />{r.finding && <Badge>{r.finding.severity}</Badge>}</span>}
          {r.investigationId && <Link to={`/nova/investigations/${r.investigationId}`} className="link font-mono text-[11px]">{r.investigationId}</Link>}
          {!r.findingId && !r.investigationId && <span className="text-fg-muted">—</span>}
        </div>
      ),
    },
    { key: "owner", header: "Owner", render: (r) => canWrite ? <OwnerCell r={r} onSave={(owner) => update(r, { owner }, `Owner → ${owner}`)} /> : r.owner },
    {
      key: "dueAt", header: "Due", className: "whitespace-nowrap", sort: (r) => r.dueAt || "9999",
      render: (r) => <span className="flex items-center gap-1.5 font-mono text-[11px]">{fmtDate(r.dueAt)}{overdue(r) && <Badge tone="crit">OVERDUE</Badge>}</span>,
    },
    {
      key: "status", header: "Status",
      render: (r) => canWrite ? (
        <select aria-label={`Status of ${r.id}`} className="input py-1 text-xs" value={r.status} disabled={act.pending} onClick={(e) => e.stopPropagation()} onChange={(e) => update(r, { status: e.target.value }, `${r.id} → ${e.target.value.replace(/_/g, " ")}`)}>
          {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
        </select>
      ) : <Badge>{r.status}</Badge>,
    },
  ];

  return (
    <div>
      <PageHeader eyebrow="NOVA" title="Remediation" description="Remediation tasks raised from findings and investigations, with owners, due dates and status tracking."
        actions={<Button variant="primary" icon={<Plus className="size-4" aria-hidden />} disabled={!canWrite} title={canWrite ? undefined : why} onClick={() => setOpen(true)}>New task</Button>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <KPI label="Open" value={state.data ? kpi.open : "…"} tone="warn" sub="Open or in progress" />
        <KPI label="Overdue" value={state.data ? kpi.overdue : "…"} tone={kpi.overdue ? "crit" : "ok"} sub="Past due date, not done" />
        <KPI label="Done" value={state.data ? kpi.done : "…"} tone="ok" sub="Completed tasks" />
      </div>
      <Card bodyClass="p-3">
        <Async state={state}>
          {(d) => <DataTable rows={d.items} columns={columns} rowKey={(r) => r.id} initialSort={{ key: "dueAt", dir: "asc" }} empty="No remediation tasks" />}
        </Async>
      </Card>
      {open && <NewTask onClose={() => setOpen(false)} onDone={() => { setOpen(false); state.reload(); }} />}
    </div>
  );
}

function OwnerCell({ r, onSave }: { r: any; onSave: (owner: string) => void }) {
  const [v, setV] = useState(r.owner);
  const commit = () => { const o = v.trim(); if (o && o !== r.owner) onSave(o); else setV(r.owner); };
  return <input aria-label={`Owner of ${r.id}`} className="input w-40 py-1 text-xs" value={v} maxLength={100} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setV(r.owner); }} />;
}

function NewTask({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const findings = useApi<{ items: any[] }>("/findings?status=active");
  const { session } = useSession();
  const [f, setF] = useState({ findingId: "", title: "", owner: session?.user?.name || "", due: new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10) });
  const { pending, run } = useAction();
  const pick = (id: string) => {
    const x = findings.data?.items.find((y) => y.id === id);
    setF({ ...f, findingId: id, title: x?.remediation || f.title, owner: x?.owner || f.owner });
  };
  const sel = findings.data?.items.find((y) => y.id === f.findingId);
  const ok = f.title.trim() && f.owner.trim();
  const submit = () => {
    if (!ok) return;
    run(() => api.post("/remediations", { title: f.title.trim(), owner: f.owner.trim(), findingId: f.findingId || undefined, ...(f.due ? { dueAt: new Date(`${f.due}T17:00:00`).toISOString() } : {}) }), { success: "Remediation task created", onDone });
  };
  return (
    <Drawer open onClose={onClose} title="New remediation task" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={pending} disabled={!ok} onClick={submit}>Create task</Button></>}>
      <div className="space-y-4">
        {findings.error ? <ErrorState error={findings.error} onRetry={findings.reload} /> : !findings.data ? <Spinner label="Loading open findings…" /> : findings.data.items.length === 0 ? <Empty title="No open findings — you can still create a standalone task" /> : (
          <Field label="Open finding" hint="Selecting a finding prefills its recommended remediation and owner.">{(id) => <Select id={id} value={f.findingId} placeholder="None (standalone task)" onChange={(e) => pick(e.target.value)} options={findings.data!.items.map((x) => ({ value: x.id, label: `${x.id} · ${x.severity} · ${x.title.slice(0, 70)}` }))} />}</Field>
        )}
        {sel && <div className="flex flex-wrap items-center gap-2 text-xs text-fg-dim"><Ref type="finding" id={sel.id} /><Badge>{sel.severity}</Badge><Badge>{sel.status}</Badge>{sel.asset && <Ref type="asset" id={sel.asset.id} label={sel.asset.name} />}</div>}
        <Field label="Title (required)">{(id) => <Input id={id} value={f.title} maxLength={500} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>
        <Field label="Owner (required)">{(id) => <Input id={id} value={f.owner} maxLength={100} onChange={(e) => setF({ ...f, owner: e.target.value })} />}</Field>
        <Field label="Due date">{(id) => <Input id={id} type="date" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} />}</Field>
      </div>
    </Drawer>
  );
}
