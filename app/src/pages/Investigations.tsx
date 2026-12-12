import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus } from "lucide-react";
import { api, qs } from "../lib/api";
import { useAction, useApi } from "../lib/hooks";
import { useSession } from "../lib/session";
import { fmtAgo, fmtDateTime } from "../lib/format";
import { Async, Badge, Button, Card, DataTable, Drawer, Field, Input, PageHeader, Select, Tabs, Textarea, type Column } from "../components/ui";

const SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFORMATIONAL"];

export default function Investigations({ kind }: { kind?: string }) {
  const incident = kind === "incident";
  const noun = incident ? "incident" : "investigation";
  const nav = useNavigate();
  const { can } = useSession();
  const state = useApi<{ items: any[] }>(`/investigations${qs({ kind })}`);
  const users = useApi<{ items: any[] }>("/users");
  const [tab, setTab] = useState("open");
  const [open, setOpen] = useState(false);
  const userName = useMemo(() => new Map((users.data?.items || []).map((u) => [u.id, u.name as string])), [users.data]);

  const counts = useMemo(() => {
    const it = state.data?.items || [];
    return { open: it.filter((i) => i.status === "open").length, in_progress: it.filter((i) => i.status === "in_progress").length, closed: it.filter((i) => i.status === "closed").length, all: it.length };
  }, [state.data]);

  const columns: Column<any>[] = [
    { key: "id", header: "ID", className: "font-mono text-[11px] text-cyan" },
    { key: "title", header: "Title", className: "min-w-64 text-fg" },
    { key: "kind", header: "Kind", render: (i) => <Badge tone={i.kind === "incident" ? "brand" : "neutral"}>{i.kind}</Badge> },
    { key: "severity", header: "Severity", render: (i) => <Badge>{i.severity}</Badge>, sort: (i) => SEVERITIES.indexOf(i.severity) },
    { key: "status", header: "Status", render: (i) => <Badge>{i.status}</Badge> },
    { key: "assignee", header: "Assignee", render: (i) => userName.get(i.assignee) || i.assignee || "Unassigned", search: (i) => userName.get(i.assignee) || i.assignee || "" },
    { key: "links", header: "Linked", className: "whitespace-nowrap font-mono text-[11px] text-fg-dim", render: (i) => `${i.linkCounts?.event ?? 0} ev · ${i.linkCounts?.asset ?? 0} as · ${i.linkCounts?.evidence ?? 0} evd · ${i.linkCounts?.finding ?? 0} fnd`, sort: (i) => i.linkCounts?.event ?? 0 },
    { key: "updatedAt", header: "Updated", className: "whitespace-nowrap font-mono text-[11px] text-fg-dim", render: (i) => <span title={fmtDateTime(i.updatedAt)}>{fmtAgo(i.updatedAt)}</span> },
  ];

  return (
    <div>
      <PageHeader
        eyebrow={incident ? "AI SECURITY" : "NOVA"}
        title={incident ? "Incidents" : "Investigations"}
        description={incident ? "AI security incidents — confirmed or suspected harmful AI behavior with linked events, assets, evidence and remediation." : "Analyst case workspace: correlated events, affected assets, evidence and findings with a full activity timeline."}
        actions={<Button variant="primary" icon={<Plus className="size-4" aria-hidden />} disabled={!can("investigations:write")} title={can("investigations:write") ? undefined : "Requires investigations:write (analyst, security administrator or administrator)"} onClick={() => setOpen(true)}>New {noun}</Button>}
      />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "open", label: `Open (${counts.open})` }, { id: "in_progress", label: `In progress (${counts.in_progress})` }, { id: "closed", label: `Closed (${counts.closed})` }, { id: "all", label: `All (${counts.all})` }]} />
      <Card bodyClass="p-3">
        <Async state={state}>
          {(d) => <DataTable rows={d.items.filter((i) => tab === "all" || i.status === tab)} columns={columns} rowKey={(i) => i.id} onRowClick={(i) => nav(`/nova/investigations/${i.id}`)} initialSort={{ key: "updatedAt", dir: "desc" }} empty={`No ${noun}s in this view`} />}
        </Async>
      </Card>
      {open && <NewDrawer kind={kind || "investigation"} users={users.data?.items || []} onClose={() => setOpen(false)} onCreated={(id) => nav(`/nova/investigations/${id}`)} />}
    </div>
  );
}

function NewDrawer({ kind: initialKind, users, onClose, onCreated }: { kind: string; users: any[]; onClose: () => void; onCreated: (id: string) => void }) {
  const { session } = useSession();
  const [f, setF] = useState({ title: "", severity: "MEDIUM", kind: initialKind, summary: "", assignee: session?.user?.id || "", correlationId: "" });
  const [touched, setTouched] = useState(false);
  const { pending, run } = useAction();
  const submit = () => {
    setTouched(true);
    if (!f.title.trim()) return;
    run(() => api.post<{ id: string }>("/investigations", { title: f.title.trim(), severity: f.severity, kind: f.kind, summary: f.summary, assignee: f.assignee || undefined, correlationId: f.correlationId.trim() || undefined }), { success: (r) => `${r.id} opened`, onDone: (r) => onCreated(r.id) });
  };
  const active = users.filter((u) => u.status !== "disabled");
  return (
    <Drawer open onClose={onClose} title={`New ${f.kind}`} subtitle="Creates a case in NOVA and emits an investigation.opened event" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={pending} onClick={submit}>Create</Button></>}>
      <div className="space-y-4">
        <Field label="Title (required)" hint={touched && !f.title.trim() ? <span className="text-red-300">Title is required.</span> : undefined}>{(id) => <Input id={id} value={f.title} required aria-invalid={touched && !f.title.trim()} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={200} />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Severity">{(id) => <Select id={id} value={f.severity} onChange={(e) => setF({ ...f, severity: e.target.value })} options={SEVERITIES} />}</Field>
          <Field label="Kind">{(id) => <Select id={id} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} options={["investigation", "incident"]} />}</Field>
        </div>
        <Field label="Assignee">{(id) => <Select id={id} value={f.assignee} placeholder="Me (default)" onChange={(e) => setF({ ...f, assignee: e.target.value })} options={active.map((u) => ({ value: u.id, label: `${u.name}${u.role ? ` · ${u.role.replace(/_/g, " ")}` : ""}` }))} />}</Field>
        <Field label="Summary">{(id) => <Textarea id={id} value={f.summary} maxLength={4000} onChange={(e) => setF({ ...f, summary: e.target.value })} />}</Field>
        <Field label="Correlation id (optional)" hint="All events sharing this correlation id — and their assets and evidence — will be linked automatically.">{(id) => <Input id={id} value={f.correlationId} placeholder="COR-…" onChange={(e) => setF({ ...f, correlationId: e.target.value })} />}</Field>
      </div>
    </Drawer>
  );
}
