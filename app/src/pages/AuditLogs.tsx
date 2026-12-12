import { useState, type FormEvent } from "react";
import { ChevronDown, ChevronRight, Download, Lock, Search } from "lucide-react";
import { qs } from "../lib/api";
import { useApi } from "../lib/hooks";
import { useSession } from "../lib/session";
import { fmtDateTime, ROLE_LABEL } from "../lib/format";
import { download, toCsv } from "../lib/export";
import { Async, Badge, Button, Card, DataTable, Field, Input, JsonView, Notice, PageHeader, Select, type Column } from "../components/ui";

const OUTCOMES = ["success", "denied", "failure", "blocked"];
const OUTCOME_TONE: Record<string, "ok" | "crit" | "warn" | "high"> = { success: "ok", denied: "crit", failure: "high", blocked: "warn" };

export default function AuditLogs() {
  const { can } = useSession();
  const allowed = can("audit:read");
  return (
    <div>
      <PageHeader eyebrow="ADMINISTRATION" title="Audit Logs" description="Tamper-evident record of every security-relevant action: who did what, to which record, from where, and whether it was allowed." />
      {allowed ? <Logs /> : (
        <Notice tone="warn"><span className="flex gap-2"><Lock className="size-4 shrink-0" aria-hidden /><span><b>Access restricted.</b> Audit logs are available to administrators, security administrators and compliance officers (permission <code>audit:read</code>). The API also refuses this request for your role (HTTP 403), and the attempt itself is recorded.</span></span></Notice>
      )}
    </div>
  );
}

function Logs() {
  const [draft, setDraft] = useState({ action: "", outcome: "" });
  const [applied, setApplied] = useState(draft);
  const state = useApi<{ items: any[]; total: number }>(`/audit${qs(applied)}`);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const forbidden = (state.error as any)?.status === 403;
  const submit = (e: FormEvent) => { e.preventDefault(); setApplied(draft); };

  const columns: Column<any>[] = [
    { key: "createdAt", header: "Time", className: "whitespace-nowrap font-mono text-[11px] text-fg-dim", render: (r) => fmtDateTime(r.createdAt) },
    { key: "actorId", header: "Actor", className: "font-mono text-[11px] text-fg" },
    { key: "actorRole", header: "Role", className: "text-xs text-fg-dim", render: (r) => ROLE_LABEL[r.actorRole] || r.actorRole },
    { key: "action", header: "Action", className: "font-mono text-[11px] text-cyan" },
    { key: "entity", header: "Entity", className: "font-mono text-[11px] text-fg-dim", render: (r) => r.entityType ? `${r.entityType}${r.entityId ? ` / ${r.entityId}` : ""}` : "—", sort: (r) => `${r.entityType || ""}${r.entityId || ""}`, search: (r) => `${r.entityType || ""} ${r.entityId || ""}` },
    { key: "outcome", header: "Outcome", render: (r) => <Badge tone={OUTCOME_TONE[r.outcome] || "neutral"}>{r.outcome}</Badge> },
    { key: "ip", header: "IP", className: "font-mono text-[11px] text-fg-muted" },
    {
      key: "details", header: "Details", search: (r) => JSON.stringify(r.details ?? {}), sort: (r) => Object.keys(r.details ?? {}).length,
      render: (r) => {
        const keys = Object.keys(r.details ?? {});
        if (!keys.length) return <span className="text-fg-muted">—</span>;
        const open = expanded.has(r.id);
        return (
          <div className="min-w-48 max-w-md">
            <button type="button" aria-expanded={open} className="inline-flex items-center gap-1 text-xs text-fg-dim hover:text-cyan" onClick={() => setExpanded((s) => { const n = new Set(s); n.has(r.id) ? n.delete(r.id) : n.add(r.id); return n; })}>
              {open ? <ChevronDown className="size-3.5" aria-hidden /> : <ChevronRight className="size-3.5" aria-hidden />}{open ? "Hide" : `${keys.length} field${keys.length === 1 ? "" : "s"}`}: <span className="font-mono">{keys.slice(0, 3).join(", ")}</span>
            </button>
            {open && <div className="mt-1.5"><JsonView value={r.details} /></div>}
          </div>
        );
      },
    },
  ];

  const exportCsv = (rows: any[]) => download(`audit-log-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.csv`, toCsv(["id", "created_at", "actor_id", "actor_role", "action", "entity_type", "entity_id", "outcome", "ip", "details"], rows.map((r) => [r.id, r.createdAt, r.actorId, r.actorRole, r.action, r.entityType, r.entityId, r.outcome, r.ip, JSON.stringify(r.details ?? {})])), "text/csv;charset=utf-8");

  return (
    <div className="space-y-4">
      <Notice><b>Append-only.</b> Audit entries are written by the server for every sensitive action. A database trigger rejects any UPDATE or DELETE on the audit table, so entries cannot be altered or removed — including by administrators.</Notice>
      <Card title="Filters">
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
          <Field label="Action contains" className="w-64">{(id) => <Input id={id} value={draft.action} placeholder="e.g. gateway, user.update" onChange={(e) => setDraft({ ...draft, action: e.target.value })} />}</Field>
          <Field label="Outcome" className="w-44">{(id) => <Select id={id} value={draft.outcome} placeholder="All outcomes" onChange={(e) => { const f = { ...draft, outcome: e.target.value }; setDraft(f); setApplied(f); }} options={OUTCOMES} />}</Field>
          <Button type="submit" variant="primary" icon={<Search className="size-4" aria-hidden />}>Apply</Button>
          {(applied.action || applied.outcome) && <Button type="button" variant="ghost" onClick={() => { const f = { action: "", outcome: "" }; setDraft(f); setApplied(f); }}>Clear</Button>}
        </form>
      </Card>
      <Card bodyClass="p-3">
        {forbidden ? (
          <Notice tone="warn">Access restricted — the server returned 403 for your role. Audit logs require the <code>audit:read</code> permission.</Notice>
        ) : (
          <Async state={state}>
            {(d) => (
              <>
                {d.total > d.items.length && <div className="mb-3"><Notice tone="warn">Showing the newest {d.items.length} of {d.total} matching entries. Narrow the filters to see older entries.</Notice></div>}
                <DataTable rows={d.items} columns={columns} rowKey={(r) => String(r.id)} pageSize={25} initialSort={{ key: "createdAt", dir: "desc" }} empty="No audit entries match"
                  toolbar={<Button size="sm" icon={<Download className="size-4" aria-hidden />} disabled={!d.items.length} onClick={() => exportCsv(d.items)}>Export CSV</Button>} />
              </>
            )}
          </Async>
        )}
      </Card>
    </div>
  );
}
