import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, GitMerge, Link2, MessageSquarePlus, Plus, Save } from "lucide-react";
import { api } from "../lib/api";
import { useAction, useApi } from "../lib/hooks";
import { useSession } from "../lib/session";
import { fmtDate, fmtDateTime, TYPE_LABEL } from "../lib/format";
import { Ref } from "../components/Inspector";
import { Async, Badge, Button, Card, Code, Empty, Field, Input, KV, Modal, PageHeader, Select, SimBadge, Textarea, Timeline } from "../components/ui";

const SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFORMATIONAL"];
const STATUSES = ["open", "in_progress", "closed"];
const tone = (s?: string) => (s === "CRITICAL" || s === "HIGH" ? "crit" : s === "MEDIUM" ? "warn" : "info") as "crit" | "warn" | "info";

export default function InvestigationDetail() {
  const { id = "" } = useParams();
  const state = useApi<any>(`/investigations/${encodeURIComponent(id)}`);
  return (
    <div>
      <Link to="/nova/investigations" className="link mb-3 inline-flex items-center gap-1 text-sm"><ArrowLeft className="size-4" aria-hidden />Investigations</Link>
      <Async state={state}>{(d) => <Workspace d={d} reload={state.reload} />}</Async>
    </div>
  );
}

function Workspace({ d, reload }: { d: any; reload: () => void }) {
  const inv = d.investigation;
  const { can } = useSession();
  const canWrite = can("investigations:write");
  const canRem = can("remediation:write");
  const why = "Requires investigations:write (analyst, security administrator or administrator)";
  const users = useApi<{ items: any[] }>("/users");
  const userName = useMemo(() => new Map((users.data?.items || []).map((u) => [u.id, u.name as string])), [users.data]);
  const act = useAction();
  const patch = (body: Record<string, unknown>, success: string, after?: () => void) => act.run(() => api.patch(`/investigations/${inv.id}`, body), { success, onDone: () => { after?.(); reload(); } });

  const [statusTarget, setStatusTarget] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [link, setLink] = useState({ type: "event", id: "" });
  const [remOpen, setRemOpen] = useState(false);

  const onStatus = (s: string) => {
    if (s === inv.status) return;
    if (s === "closed" || inv.status === "closed") setStatusTarget(s);
    else patch({ status: s }, `Status → ${s.replace(/_/g, " ")}`);
  };

  return (
    <>
      <PageHeader
        eyebrow={inv.kind === "incident" ? "AI SECURITY · INCIDENT" : "NOVA · INVESTIGATION"}
        title={inv.title}
        description={<span className="flex flex-wrap items-center gap-2"><Code>{inv.id}</Code><Badge>{inv.severity}</Badge><Badge>{inv.status}</Badge><Badge tone={inv.kind === "incident" ? "brand" : "neutral"}>{inv.kind}</Badge>
          {inv.correlationId && <Link to={`/nova/events?correlation=${encodeURIComponent(inv.correlationId)}`} className="inline-flex items-center gap-1 rounded border border-line-strong bg-ink-750 px-1.5 py-0.5 font-mono text-[11px] text-cyan hover:border-cyan/60" title="Open correlated events in Event Explorer"><GitMerge className="size-3" aria-hidden />{inv.correlationId}</Link>}
        </span>}
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card title="Summary" actions={canWrite && summary === null ? <Button size="sm" variant="ghost" onClick={() => setSummary(inv.summary || "")}>Edit</Button> : undefined}>
            {summary === null ? (
              <p className="whitespace-pre-wrap text-sm text-fg-dim">{inv.summary || <span className="text-fg-muted">No summary yet.</span>}</p>
            ) : (
              <div className="space-y-2">
                <Field label="Summary">{(fid) => <Textarea id={fid} value={summary} maxLength={4000} onChange={(e) => setSummary(e.target.value)} />}</Field>
                <div className="flex gap-2"><Button size="sm" variant="primary" icon={<Save className="size-4" aria-hidden />} loading={act.pending} onClick={() => patch({ summary }, "Summary saved", () => setSummary(null))}>Save</Button><Button size="sm" variant="ghost" onClick={() => setSummary(null)}>Cancel</Button></div>
              </div>
            )}
          </Card>

          <Card title="Timeline" subtitle="Linked events and analyst activity in chronological order">
            <Timeline items={(d.timeline || []).map((t: any) => ({
              at: t.at,
              tone: t.kind === "event" ? tone(d.events.find((e: any) => e.eventId === t.ref?.id)?.severity) : t.kind === "status" ? "ok" : "neutral",
              title: <span className="flex flex-wrap items-center gap-2"><span className="font-mono text-[11px] text-cyan">{t.actor}</span><Badge tone="neutral">{t.kind}</Badge>{t.ref && <Ref type={t.ref.type} id={t.ref.id} />}</span>,
              body: t.body,
            }))} />
          </Card>

          <Card title={`Linked events (${d.events.length})`} bodyClass="p-0">
            {d.events.length ? (
              <ul className="divide-y divide-line">
                {d.events.map((e: any) => (
                  <li key={e.eventId} className="flex flex-wrap items-center gap-2 px-4 py-2">
                    <Ref type="event" id={e.eventId} />
                    <span className="font-mono text-[11px] text-fg-muted">{e.sourceSystem}</span>
                    <Badge>{e.severity}</Badge>{e.decision && <Badge>{e.decision}</Badge>}
                    <span className="font-mono text-[11px] text-cyan">{e.eventType}</span>
                    <span className="min-w-0 flex-1 truncate text-xs text-fg-dim" title={e.description}>{e.description}</span>
                    {e.simulated && <SimBadge />}
                  </li>
                ))}
              </ul>
            ) : <Empty title="No linked events" />}
          </Card>

          <div className="grid gap-4 md:grid-cols-3">
            <Card title={`Assets (${d.assets.length})`}>
              {d.assets.length ? <div className="flex flex-col items-start gap-1.5">{d.assets.map((a: any) => <span key={a.id} className="flex flex-wrap items-center gap-1.5"><Ref type="asset" id={a.id} label={a.name} /><span className="text-[11px] text-fg-muted">{TYPE_LABEL[a.type] || a.type}</span></span>)}</div> : <Empty title="None linked" />}
            </Card>
            <Card title={`Evidence (${d.evidence.length})`}>
              {d.evidence.length ? <div className="flex flex-col items-start gap-1.5">{d.evidence.map((e: any) => <span key={e.id} className="flex flex-col gap-0.5"><Ref type="evidence" id={e.id} /><span className="text-[11px] text-fg-muted">{e.title}</span></span>)}</div> : <Empty title="None linked" />}
            </Card>
            <Card title={`Findings (${d.findings.length})`}>
              {d.findings.length ? <div className="flex flex-col items-start gap-1.5">{d.findings.map((f: any) => <span key={f.id} className="flex flex-wrap items-center gap-1.5"><Ref type="finding" id={f.id} /><Badge>{f.severity}</Badge><span className="text-[11px] text-fg-muted">{f.title}</span></span>)}</div> : <Empty title="None linked" />}
            </Card>
          </div>

          <Card title={`Remediation tasks (${d.remediations.length})`} actions={<Button size="sm" icon={<Plus className="size-4" aria-hidden />} disabled={!canRem} title={canRem ? undefined : "Requires remediation:write"} onClick={() => setRemOpen(true)}>Add remediation task</Button>} bodyClass="p-0">
            {d.remediations.length ? (
              <ul className="divide-y divide-line">
                {d.remediations.map((r: any) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-2 px-4 py-2 text-sm">
                    <Ref type="remediation" id={r.id} />
                    <span className="min-w-0 flex-1 text-fg">{r.title}</span>
                    <span className="text-xs text-fg-muted">{r.owner} · due {fmtDate(r.dueAt)}</span>
                    <Badge>{r.status}</Badge>
                  </li>
                ))}
              </ul>
            ) : <Empty title="No remediation tasks" />}
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="Case details">
            <KV rows={[
              ["Assignee", userName.get(inv.assignee) || inv.assignee || "Unassigned"],
              ["Created by", userName.get(inv.createdBy) || inv.createdBy],
              ["Created", fmtDateTime(inv.createdAt)],
              ["Updated", fmtDateTime(inv.updatedAt)],
              ["Closed", fmtDateTime(inv.closedAt)],
            ]} />
          </Card>

          <Card title="Actions" subtitle={canWrite ? "Changes are audited and appear on the timeline" : why}>
            <div className="space-y-3">
              <Field label="Status">{(fid) => <Select id={fid} value={inv.status} disabled={!canWrite || act.pending} title={canWrite ? undefined : why} onChange={(e) => onStatus(e.target.value)} options={STATUSES} />}</Field>
              <Field label="Severity">{(fid) => <Select id={fid} value={inv.severity} disabled={!canWrite || act.pending} title={canWrite ? undefined : why} onChange={(e) => patch({ severity: e.target.value }, `Severity → ${e.target.value}`)} options={SEVERITIES} />}</Field>
              <Field label="Assignee">{(fid) => <Select id={fid} value={inv.assignee || ""} disabled={!canWrite || act.pending || !users.data} title={canWrite ? undefined : why} placeholder="Unassigned" onChange={(e) => e.target.value && patch({ assignee: e.target.value }, `Assigned to ${userName.get(e.target.value) || e.target.value}`)} options={[...(users.data?.items || []).filter((u) => u.status !== "disabled").map((u) => ({ value: u.id, label: u.name })), ...(inv.assignee && !userName.has(inv.assignee) ? [{ value: inv.assignee, label: inv.assignee }] : [])]} />}</Field>
            </div>
          </Card>

          <Card title="Add analyst note">
            <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (!note.trim()) return; act.run(() => api.post(`/investigations/${inv.id}/notes`, { body: note.trim() }), { success: "Note added", onDone: () => { setNote(""); reload(); } }); }}>
              <Field label="Note">{(fid) => <Textarea id={fid} value={note} disabled={!canWrite} maxLength={4000} placeholder={canWrite ? "Findings, hypotheses, next steps…" : why} onChange={(e) => setNote(e.target.value)} />}</Field>
              <Button type="submit" size="sm" variant="primary" icon={<MessageSquarePlus className="size-4" aria-hidden />} disabled={!canWrite || !note.trim()} loading={act.pending}>Add note</Button>
            </form>
          </Card>

          <Card title="Link a record" subtitle="Attach an existing event, asset, evidence record or finding">
            <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); const rid = link.id.trim(); if (!rid) return; act.run(() => api.post(`/investigations/${inv.id}/links`, { type: link.type, id: rid }), { success: `Linked ${link.type} ${rid}`, onDone: () => { setLink({ ...link, id: "" }); reload(); } }); }}>
              <div className="grid grid-cols-[120px_1fr] gap-2">
                <Field label="Type">{(fid) => <Select id={fid} value={link.type} disabled={!canWrite} onChange={(e) => setLink({ ...link, type: e.target.value })} options={["event", "asset", "evidence", "finding"]} />}</Field>
                <Field label="Record id">{(fid) => <Input id={fid} value={link.id} disabled={!canWrite} placeholder="e.g. EVT-…, AGT-001" onChange={(e) => setLink({ ...link, id: e.target.value })} />}</Field>
              </div>
              <Button type="submit" size="sm" icon={<Link2 className="size-4" aria-hidden />} disabled={!canWrite || !link.id.trim()} title={canWrite ? undefined : why} loading={act.pending}>Link record</Button>
            </form>
          </Card>
        </div>
      </div>

      {statusTarget && <StatusModal from={inv.status} to={statusTarget} pending={act.pending} onClose={() => setStatusTarget(null)} onConfirm={(n) => patch({ status: statusTarget, note: n }, statusTarget === "closed" ? `${inv.id} closed` : `${inv.id} reopened`, () => setStatusTarget(null))} />}
      {remOpen && <RemediationModal investigationId={inv.id} onClose={() => setRemOpen(false)} onDone={() => { setRemOpen(false); reload(); }} />}
    </>
  );
}

function StatusModal({ from, to, pending, onClose, onConfirm }: { from: string; to: string; pending: boolean; onClose: () => void; onConfirm: (note: string) => void }) {
  const [note, setNote] = useState("");
  const closing = to === "closed";
  return (
    <Modal open onClose={onClose} title={closing ? "Close investigation" : "Reopen investigation"} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant={closing ? "danger" : "primary"} loading={pending} disabled={!note.trim()} onClick={() => onConfirm(note.trim())}>{closing ? "Close" : "Reopen"}</Button></>}>
      <div className="space-y-3">
        <p className="text-sm text-fg-dim">Status <Badge>{from}</Badge> → <Badge>{to}</Badge>. A note is required and is recorded on the timeline and in the audit log.</p>
        <Field label={closing ? "Closing note (required)" : "Reason for reopening (required)"}>{(id) => <Textarea id={id} value={note} required maxLength={2000} onChange={(e) => setNote(e.target.value)} />}</Field>
      </div>
    </Modal>
  );
}

function RemediationModal({ investigationId, onClose, onDone }: { investigationId: string; onClose: () => void; onDone: () => void }) {
  const { session } = useSession();
  const [f, setF] = useState({ title: "", owner: session?.user?.name || "", due: new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10) });
  const { pending, run } = useAction();
  const ok = f.title.trim() && f.owner.trim();
  const submit = () => {
    if (!ok) return;
    run(() => api.post("/remediations", { title: f.title.trim(), owner: f.owner.trim(), investigationId, ...(f.due ? { dueAt: new Date(`${f.due}T17:00:00`).toISOString() } : {}) }), { success: "Remediation task created", onDone });
  };
  return (
    <Modal open onClose={onClose} title="Add remediation task" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={pending} disabled={!ok} onClick={submit}>Create task</Button></>}>
      <div className="space-y-3">
        <Field label="Title (required)">{(id) => <Input id={id} value={f.title} maxLength={500} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>
        <Field label="Owner (required)">{(id) => <Input id={id} value={f.owner} maxLength={100} onChange={(e) => setF({ ...f, owner: e.target.value })} />}</Field>
        <Field label="Due date">{(id) => <Input id={id} type="date" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} />}</Field>
      </div>
    </Modal>
  );
}
