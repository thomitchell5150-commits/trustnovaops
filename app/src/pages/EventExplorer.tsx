import { useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Download, FolderPlus, GitMerge, RotateCcw, Search } from "lucide-react";
import { api, qs } from "../lib/api";
import { useAction, useApi } from "../lib/hooks";
import { useSession } from "../lib/session";
import { fmtDateTime } from "../lib/format";
import { download, toCsv } from "../lib/export";
import { Ref, useInspector } from "../components/Inspector";
import { Async, Badge, Button, Card, Code, DataTable, Field, Input, Modal, Notice, PageHeader, Select, SimBadge, type Column } from "../components/ui";
import { SOURCES, SourceChip } from "./Nova";

const SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFORMATIONAL"];
const STATUSES = ["new", "triaged", "in_investigation", "closed"];
const DECISIONS = ["ALLOW", "REQUIRE_APPROVAL", "DENY"];
const KEYS = ["days", "source", "severity", "status", "type", "agent", "asset", "decision", "correlation", "q"] as const;
type Filters = Record<(typeof KEYS)[number], string>;

const CSV_FIELDS: [string, (e: any) => unknown][] = [
  ["event_id", (e) => e.eventId], ["timestamp", (e) => e.timestamp], ["tenant_id", (e) => e.tenantId], ["source_system", (e) => e.sourceSystem],
  ["asset_id", (e) => e.assetId], ["agent_id", (e) => e.agentId], ["user_id", (e) => e.userId], ["event_type", (e) => e.eventType],
  ["severity", (e) => e.severity], ["policy_id", (e) => e.policyId], ["policy_version", (e) => e.policyVersion], ["decision", (e) => e.decision],
  ["description", (e) => e.description], ["evidence_reference", (e) => e.evidenceReference], ["correlation_id", (e) => e.correlationId],
  ["status", (e) => e.status], ["simulated", (e) => (e.simulated ? "true" : "false")],
];
const sevRank = (s: string) => SEVERITIES.indexOf(s) === -1 ? 99 : SEVERITIES.indexOf(s);

export default function EventExplorer() {
  const [params, setParams] = useSearchParams();
  const initial = (): Filters => Object.fromEntries(KEYS.map((k) => [k, params.get(k) || (k === "days" ? (params.get("correlation") ? "90" : "7") : "")])) as Filters;
  const [draft, setDraft] = useState<Filters>(initial);
  const [applied, setApplied] = useState<Filters>(initial);
  const { can } = useSession();
  const inspect = useInspector();
  const nav = useNavigate();
  const agents = useApi<{ items: any[] }>("/agents");
  const path = `/events${qs({ ...applied, limit: 500 })}`;
  const state = useApi<{ items: any[]; total: number }>(path);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [modal, setModal] = useState<null | "selected" | "correlation">(null);
  const triage = useAction();
  const canTriage = can("events:triage");
  const canInv = can("investigations:write");

  const apply = (f: Filters) => {
    setApplied(f);
    setSelected(new Set());
    const p = new URLSearchParams();
    KEYS.forEach((k) => { if (f[k] && !(k === "days" && f[k] === "7")) p.set(k, f[k]); });
    setParams(p, { replace: true });
  };
  const setNow = (k: keyof Filters, v: string) => { const f = { ...draft, [k]: v }; setDraft(f); apply(f); };
  const submit = (e: FormEvent) => { e.preventDefault(); apply(draft); };
  const reset = () => { const f = Object.fromEntries(KEYS.map((k) => [k, k === "days" ? "7" : ""])) as Filters; setDraft(f); apply(f); };

  const rows = state.data?.items || [];
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.eventId));

  const exportCsv = () => {
    download(`nova-events-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.csv`, toCsv(CSV_FIELDS.map((f) => f[0]), rows.map((e) => CSV_FIELDS.map(([, g]) => g(e) as any))), "text/csv;charset=utf-8");
  };

  const columns = useMemo<Column<any>[]>(() => [
    ...(canInv ? [{
      key: "_sel", header: "Select", className: "w-10",
      render: (e: any) => <input type="checkbox" className="accent-cyan" aria-label={`Select event ${e.eventId}`} checked={selected.has(e.eventId)} onClick={(ev) => ev.stopPropagation()} onChange={() => toggle(e.eventId)} />,
    } as Column<any>] : []),
    { key: "eventId", header: "event_id", render: (e) => <Ref type="event" id={e.eventId} /> },
    { key: "timestamp", header: "timestamp", className: "whitespace-nowrap font-mono text-[11px] text-fg-dim", render: (e) => fmtDateTime(e.timestamp), sort: (e) => e.timestamp },
    { key: "tenantId", header: "tenant", className: "font-mono text-[10.5px] text-fg-muted" },
    { key: "sourceSystem", header: "source_system", render: (e) => <SourceChip source={e.sourceSystem} /> },
    { key: "assetId", header: "asset_id", render: (e) => e.assetId ? <Ref type="asset" id={e.assetId} /> : <span className="text-fg-muted">—</span> },
    { key: "agentId", header: "agent_id", render: (e) => e.agentId ? <Ref type="asset" id={e.agentId} /> : <span className="text-fg-muted">—</span> },
    { key: "userId", header: "user_id", className: "font-mono text-[11px] text-fg-dim" },
    { key: "eventType", header: "event_type", className: "whitespace-nowrap font-mono text-[11px] text-cyan" },
    { key: "severity", header: "severity", render: (e) => <Badge>{e.severity}</Badge>, sort: (e) => sevRank(e.severity) },
    { key: "policy", header: "policy", className: "whitespace-nowrap font-mono text-[11px] text-fg-dim", render: (e) => e.policyId ? `${e.policyId} v${e.policyVersion ?? "?"}` : "—", sort: (e) => e.policyId || "" },
    { key: "decision", header: "decision", render: (e) => e.decision ? <Badge>{e.decision}</Badge> : <span className="text-fg-muted">—</span>, sort: (e) => e.decision || "" },
    { key: "description", header: "description", className: "min-w-64 max-w-md text-xs text-fg-dim", render: (e) => <span className="line-clamp-2" title={e.description}>{e.description}{e.simulated && <> <SimBadge /></>}</span> },
    { key: "evidenceReference", header: "evidence", render: (e) => e.evidenceReference ? <Ref type="evidence" id={e.evidenceReference} /> : <span className="text-fg-muted">—</span>, sort: (e) => e.evidenceReference || "" },
    { key: "correlationId", header: "correlation_id", render: (e) => <button type="button" className="font-mono text-[10.5px] text-fg-dim hover:text-cyan" title="Filter by this correlation id" onClick={(ev) => { ev.stopPropagation(); setNow("correlation", e.correlationId); }}>{e.correlationId}</button> },
    {
      key: "status", header: "status",
      render: (e) => canTriage ? (
        <select aria-label={`Triage status for ${e.eventId}`} className="input py-1 text-xs" value={e.status} disabled={triage.pending} onClick={(ev) => ev.stopPropagation()} onKeyDown={(ev) => ev.stopPropagation()}
          onChange={(ev) => { const status = ev.target.value; triage.run(() => api.patch(`/events/${e.eventId}/status`, { status }), { success: `${e.eventId} → ${status.replace(/_/g, " ")}`, onDone: () => state.setData((d) => d ? { ...d, items: d.items.map((x) => x.eventId === e.eventId ? { ...x, status } : x) } : d) }); }}>
          {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
        </select>
      ) : <Badge>{e.status}</Badge>,
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [canInv, canTriage, selected, triage.pending, draft]);

  const selectedEvents = rows.filter((r) => selected.has(r.eventId));

  return (
    <div>
      <PageHeader eyebrow="NOVA" title="Event Explorer" description="Search the normalized NOVA event store across every module. Each event carries the common schema: identity, asset, policy, decision, evidence reference and correlation id." />

      <Card className="mb-4" title="Filters" subtitle="Select filters apply immediately; text filters apply on Enter or Apply.">
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
          <Field label="Time range">{(id) => <Select id={id} value={draft.days} onChange={(e) => setNow("days", e.target.value)} options={[{ value: "1", label: "Last 24 hours" }, { value: "7", label: "Last 7 days" }, { value: "30", label: "Last 30 days" }, { value: "90", label: "Last 90 days" }]} />}</Field>
          <Field label="Source system">{(id) => <Select id={id} value={draft.source} placeholder="All sources" onChange={(e) => setNow("source", e.target.value)} options={[...SOURCES]} />}</Field>
          <Field label="Severity">{(id) => <Select id={id} value={draft.severity} placeholder="All severities" onChange={(e) => setNow("severity", e.target.value)} options={SEVERITIES} />}</Field>
          <Field label="Status">{(id) => <Select id={id} value={draft.status} placeholder="All statuses" onChange={(e) => setNow("status", e.target.value)} options={STATUSES} />}</Field>
          <Field label="Decision">{(id) => <Select id={id} value={draft.decision} placeholder="Any decision" onChange={(e) => setNow("decision", e.target.value)} options={DECISIONS} />}</Field>
          <Field label="Agent">{(id) => <Select id={id} value={draft.agent} placeholder="All agents" onChange={(e) => setNow("agent", e.target.value)} options={[...(agents.data?.items || []).map((a) => ({ value: a.id, label: `${a.name} (${a.id})` })), ...(draft.agent && !(agents.data?.items || []).some((a) => a.id === draft.agent) ? [{ value: draft.agent, label: draft.agent }] : [])]} />}</Field>
          <Field label="Event type prefix">{(id) => <Input id={id} value={draft.type} placeholder="e.g. policy." onChange={(e) => setDraft({ ...draft, type: e.target.value })} />}</Field>
          <Field label="Asset id">{(id) => <Input id={id} value={draft.asset} placeholder="e.g. DS-004" onChange={(e) => setDraft({ ...draft, asset: e.target.value })} />}</Field>
          <Field label="Correlation id">{(id) => <Input id={id} value={draft.correlation} placeholder="COR-…" onChange={(e) => setDraft({ ...draft, correlation: e.target.value })} />}</Field>
          <Field label="Free text">{(id) => <Input id={id} value={draft.q} placeholder="id, description, type…" onChange={(e) => setDraft({ ...draft, q: e.target.value })} />}</Field>
          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4 xl:col-span-5">
            <Button type="submit" variant="primary" icon={<Search className="size-4" aria-hidden />}>Apply</Button>
            <Button type="button" variant="ghost" icon={<RotateCcw className="size-4" aria-hidden />} onClick={reset}>Reset</Button>
          </div>
        </form>
      </Card>

      {applied.correlation && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-md border border-cyan/30 bg-cyan/5 px-3 py-2 text-sm">
          <GitMerge className="size-4 text-cyan" aria-hidden />
          <span className="text-fg-dim">Correlated chain <Code>{applied.correlation}</Code> · {rows.length} event(s)</span>
          <Button size="sm" className="ml-auto" disabled={!canInv || !rows.length} title={canInv ? "Open an investigation linking every event in this correlation chain" : "Requires investigations:write (analyst, security administrator or administrator)"} icon={<FolderPlus className="size-4" aria-hidden />} onClick={() => setModal("correlation")}>Investigate correlation</Button>
        </div>
      )}

      <Card bodyClass="p-3">
        <Async state={state}>
          {(d) => (
            <>
              {d.total > d.items.length && <div className="mb-3"><Notice tone="warn">Showing the newest {d.items.length} of {d.total} matching events. Narrow the filters to see the rest.</Notice></div>}
              <DataTable
                rows={d.items}
                columns={columns}
                rowKey={(e) => e.eventId}
                onRowClick={(e) => inspect("event", e.eventId)}
                pageSize={25}
                initialSort={{ key: "timestamp", dir: "desc" }}
                empty="No events match these filters"
                toolbar={<>
                  <Button size="sm" icon={<Download className="size-4" aria-hidden />} disabled={!d.items.length} onClick={exportCsv}>Export CSV</Button>
                  {canInv && <>
                    <Button size="sm" variant="ghost" disabled={!d.items.length} onClick={() => setSelected(allSelected ? new Set() : new Set(d.items.map((e) => e.eventId)))}>{allSelected ? "Clear selection" : "Select all"}</Button>
                    <Button size="sm" variant="primary" disabled={!selected.size} icon={<FolderPlus className="size-4" aria-hidden />} onClick={() => setModal("selected")}>Open investigation from selected ({selected.size})</Button>
                  </>}
                  {!canInv && <span className="text-[11px] text-fg-muted" title="Requires investigations:write">Opening investigations requires an analyst role.</span>}
                </>}
              />
            </>
          )}
        </Async>
      </Card>

      {modal && (
        <OpenInvestigationModal
          mode={modal}
          events={modal === "selected" ? selectedEvents : rows}
          correlationId={applied.correlation}
          onClose={() => setModal(null)}
          onCreated={(id) => nav(`/nova/investigations/${id}`)}
        />
      )}
    </div>
  );
}

function OpenInvestigationModal({ mode, events, correlationId, onClose, onCreated }: { mode: "selected" | "correlation"; events: any[]; correlationId: string; onClose: () => void; onCreated: (id: string) => void }) {
  const worst = events.map((e) => e.severity).sort((a, b) => sevRank(a) - sevRank(b))[0] || "MEDIUM";
  const [title, setTitle] = useState(mode === "correlation" ? `Correlated activity ${correlationId}` : `Investigation of ${events.length} selected event${events.length === 1 ? "" : "s"}`);
  const [severity, setSeverity] = useState(worst === "INFORMATIONAL" ? "LOW" : worst);
  const { pending, run } = useAction();
  const create = () => {
    if (!title.trim()) return;
    const body = mode === "correlation"
      ? { title: title.trim(), severity, correlationId, summary: `Opened from Event Explorer for correlation ${correlationId} (${events.length} events).` }
      : { title: title.trim(), severity, eventIds: events.slice(0, 100).map((e) => e.eventId), summary: `Opened from Event Explorer with ${events.length} selected event(s).` };
    run(() => api.post<{ id: string }>("/investigations", body), { success: (r) => `Investigation ${r.id} opened`, onDone: (r) => onCreated(r.id) });
  };
  return (
    <Modal open onClose={onClose} title={mode === "correlation" ? "Investigate correlation" : "Open investigation"} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={pending} disabled={!title.trim()} onClick={create}>Open investigation</Button></>}>
      <div className="space-y-3">
        <p className="text-sm text-fg-dim">{mode === "correlation" ? <>All events sharing <Code>{correlationId}</Code>, plus their assets and evidence, will be linked.</> : <>{events.length} event(s) and their referenced assets and evidence will be linked.{events.length > 100 && " Only the first 100 are linked."}</>} New/triaged events move to <b>in investigation</b>.</p>
        <Field label="Title">{(id) => <Input id={id} value={title} required onChange={(e) => setTitle(e.target.value)} />}</Field>
        <Field label="Severity">{(id) => <Select id={id} value={severity} onChange={(e) => setSeverity(e.target.value)} options={SEVERITIES} />}</Field>
      </div>
    </Modal>
  );
}
