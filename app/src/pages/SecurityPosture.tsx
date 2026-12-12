import { useMemo, useState } from "react";
import { Download, Plus, Radar } from "lucide-react";
import { api, qs } from "../lib/api";
import { useAction, useApi } from "../lib/hooks";
import { useSession } from "../lib/session";
import { fmtAgo, fmtDateTime, titleCase, TYPE_LABEL } from "../lib/format";
import { download, toCsv } from "../lib/export";
import { Ref, useInspector } from "../components/Inspector";
import { Async, Badge, Button, Card, DataTable, Drawer, Empty, Field, Input, KPI, KV, Notice, PageHeader, ScoreBar, Select, Tabs, Textarea, Timeline, cx, type Column } from "../components/ui";

const SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFORMATIONAL"];
const CATEGORIES = ["endpoint_exposure", "agent_privileges", "authentication", "data_restrictions", "logging", "policy_coverage", "model_approval", "tool_authorization", "testing", "evidence"];
const SOURCES = ["posture", "manual", "testing"];
const SEV_TONE: Record<string, "crit" | "warn" | "info" | "neutral"> = { CRITICAL: "crit", HIGH: "crit", MEDIUM: "warn", LOW: "info", INFORMATIONAL: "neutral" };

interface ScoreItem { id?: string; name: string; score: number; assets?: number }
interface Posture {
  scores: { overall: number; byApplication: ScoreItem[]; byModel: ScoreItem[]; byAgent: ScoreItem[]; byBusinessUnit: ScoreItem[]; byEnvironment: ScoreItem[] };
  categories: { category: string; failing: number; openFindings: number }[];
  evidenceGaps: { id: string; title: string }[];
  severityCounts: { name: string; value: number }[];
  lastAssessedAt: string | null;
}
interface Finding {
  id: string; checkKey: string | null; assetId: string | null; severity: string; category: string; title: string; description: string; policyId: string | null;
  controlIds: string[]; source: string; owner: string | null; remediation: string; status: string; detectedAt: string; closedAt: string | null; correlationId: string | null;
  asset?: { id: string; name: string; type: string; businessUnit: string; environment: string } | null;
}
interface FindingDetail {
  finding: Finding; asset: any; activities: { id: number; kind: string; actor: string; body: string; createdAt: string }[];
  evidence: { id: string; title: string; type: string; sourceSystem: string }[]; investigations: { id: string; title: string }[];
  remediations: { id: string; title: string; owner: string; status: string; dueAt: string | null }[];
}

export default function SecurityPosture() {
  const { can } = useSession();
  const posture = useApi<Posture>("/posture");
  const [f, setF] = useState({ status: "active", severity: "", category: "", source: "", q: "" });
  const findings = useApi<{ items: Finding[]; total: number }>(`/findings${qs({ ...f, status: f.status === "all" ? "" : f.status })}`);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [tab, setTab] = useState("application");
  const { pending, run } = useAction();
  const inspect = useInspector();
  const reloadAll = () => { posture.reload(); findings.reload(); };
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const focusFindings = () => setTimeout(() => document.getElementById("findings-table")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);

  const assess = () => run(() => api.post<{ checksFailing: number; created: number; reopened: number; resolved: number }>("/posture/assess"), {
    success: (r) => `${r.checksFailing} failing checks, ${r.created} new, ${r.resolved} resolved${r.reopened ? `, ${r.reopened} reopened` : ""}`, onDone: reloadAll,
  });
  const exportCsv = () => {
    const rows = findings.data?.items || [];
    download(`findings-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(["ID", "Asset ID", "Asset", "Severity", "Category", "Title", "Policy", "Controls", "Source", "Detected", "Owner", "Remediation", "Status", "Closed"],
      rows.map((x) => [x.id, x.assetId, x.asset?.name, x.severity, x.category, x.title, x.policyId, (x.controlIds || []).join("; "), x.source, x.detectedAt, x.owner, x.remediation, x.status, x.closedAt])), "text/csv;charset=utf-8");
  };

  const cols: Column<Finding>[] = [
    { key: "id", header: "ID", render: (x) => <span className="font-mono text-xs text-cyan">{x.id}</span> },
    { key: "asset", header: "Asset", sort: (x) => x.asset?.name || x.assetId || "", render: (x) => (x.assetId ? <Ref type="asset" id={x.assetId} label={x.asset?.name || x.assetId} /> : <span className="text-fg-muted">—</span>) },
    { key: "severity", header: "Severity", sort: (x) => SEVERITIES.indexOf(x.severity), render: (x) => <Badge>{x.severity}</Badge> },
    { key: "category", header: "Category", render: (x) => <span className="text-xs text-fg-dim">{titleCase(x.category)}</span> },
    { key: "title", header: "Title", render: (x) => <span className="text-fg">{x.title}</span> },
    { key: "policyId", header: "Policy", render: (x) => (x.policyId ? <Ref type="policy" id={x.policyId} /> : <span className="text-fg-muted">—</span>) },
    { key: "detectedAt", header: "Detected", render: (x) => <span className="whitespace-nowrap text-xs text-fg-dim" title={fmtDateTime(x.detectedAt)}>{fmtAgo(x.detectedAt)}</span> },
    { key: "owner", header: "Owner", render: (x) => x.owner || <span className="text-fg-muted">Unassigned</span> },
    { key: "remediation", header: "Remediation", render: (x) => <span className="line-clamp-2 max-w-xs text-xs text-fg-dim" title={x.remediation}>{x.remediation || "—"}</span> },
    { key: "status", header: "Status", render: (x) => <Badge>{x.status}</Badge> },
  ];

  const scoreTabs: Record<string, keyof Posture["scores"]> = { application: "byApplication", model: "byModel", agent: "byAgent", business_unit: "byBusinessUnit", environment: "byEnvironment" };

  return (
    <div>
      <PageHeader eyebrow="POSTURE" title="AI Security Posture" description="Continuous posture checks across AI endpoints, agents, identities, data, logging, policies, models, tools, testing and evidence. Scores update as findings are opened and closed."
        actions={<>
          <Button icon={<Plus className="size-4" aria-hidden />} disabled={!can("findings:write")} title={can("findings:write") ? undefined : "Requires findings:write"} onClick={() => setCreating(true)}>New finding</Button>
          <Button variant="primary" icon={<Radar className="size-4" aria-hidden />} loading={pending} disabled={!can("posture:assess")} title={can("posture:assess") ? "Re-run all posture checks against current records" : "Your role cannot run posture assessments (posture:assess)"} onClick={assess}>Run posture assessment</Button>
        </>} />

      <Async state={posture}>
        {(p) => (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3 xl:grid-cols-6">
              <KPI label="Overall posture" value={p.scores.overall} tone={p.scores.overall >= 80 ? "ok" : p.scores.overall >= 60 ? "warn" : "crit"} sub={p.lastAssessedAt ? `assessed ${fmtAgo(p.lastAssessedAt)}` : "not yet assessed"} />
              {SEVERITIES.map((s) => {
                const v = p.severityCounts.find((c) => c.name === s)?.value ?? 0;
                return <KPI key={s} label={s} value={v} tone={v ? SEV_TONE[s] : "neutral"} sub="open findings — filter" onClick={() => { setF((x) => ({ ...x, status: "active", severity: x.severity === s ? "" : s })); focusFindings(); }} />;
              })}
            </div>

            <Card title="Assessment categories" subtitle="Failing checks and open findings per category. Select a category to filter the findings table.">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                {p.categories.map((c) => (
                  <button key={c.category} onClick={() => { setF((x) => ({ ...x, category: x.category === c.category ? "" : c.category })); focusFindings(); }} aria-pressed={f.category === c.category}
                    className={cx("rounded-md border px-3 py-2.5 text-left transition-colors hover:border-cyan/60", f.category === c.category ? "border-cyan bg-cyan/5" : "border-line bg-ink-800/50")}>
                    <div className="text-sm text-white">{titleCase(c.category)}</div>
                    <div className="mt-1.5 flex items-center gap-2 text-xs">
                      <Badge tone={c.failing ? "crit" : "ok"}>{c.failing} failing</Badge>
                      <span className="text-fg-muted">{c.openFindings} open</span>
                    </div>
                  </button>
                ))}
              </div>
            </Card>

            <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
              <Card title="Posture scores" subtitle="Lower scores have more open finding weight">
                <Tabs value={tab} onChange={setTab} tabs={Object.keys(scoreTabs).map((k) => ({ id: k, label: titleCase(k) }))} />
                {(() => {
                  const items = [...(p.scores[scoreTabs[tab]] as ScoreItem[])].sort((a, b) => a.score - b.score);
                  if (!items.length) return <Empty title="No active assets in this view" />;
                  return (
                    <ul className="max-h-80 space-y-1 overflow-auto pr-1">
                      {items.map((it) => (
                        <li key={it.id || it.name}>
                          {it.id ? (
                            <button onClick={() => inspect("asset", it.id!)} className="flex w-full items-center justify-between gap-3 rounded px-2 py-1.5 text-left hover:bg-ink-700/60">
                              <span className="text-sm text-fg">{it.name} <span className="font-mono text-[11px] text-fg-muted">{it.id}</span></span><ScoreBar value={it.score} />
                            </button>
                          ) : (
                            <div className="flex items-center justify-between gap-3 px-2 py-1.5"><span className="text-sm text-fg">{it.name}{it.assets !== undefined && <span className="ml-2 text-xs text-fg-muted">{it.assets} assets</span>}</span><ScoreBar value={it.score} /></div>
                          )}
                        </li>
                      ))}
                    </ul>
                  );
                })()}
              </Card>
              <Card title={`Evidence gaps (${p.evidenceGaps.length})`} subtitle="Applicable controls with no linked evidence">
                {p.evidenceGaps.length ? (
                  <ul className="max-h-96 space-y-1.5 overflow-auto pr-1">
                    {p.evidenceGaps.map((g) => <li key={g.id} className="flex items-start gap-2 text-sm"><Ref type="control" id={g.id} /><span className="text-fg-dim">{g.title}</span></li>)}
                  </ul>
                ) : <Empty title="Every applicable control has evidence" />}
              </Card>
            </div>
          </div>
        )}
      </Async>

      <div id="findings-table" className="mt-4 scroll-mt-4">
        <Card title="Findings" subtitle="Select a finding to manage it" actions={<Button size="sm" icon={<Download className="size-3.5" aria-hidden />} disabled={!findings.data?.items.length} onClick={exportCsv}>Export CSV</Button>}>
          <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="Status">{(id) => <Select id={id} value={f.status} onChange={(e) => set("status", e.target.value)} options={[{ value: "active", label: "Active (not closed)" }, { value: "open", label: "Open" }, { value: "in_progress", label: "In progress" }, { value: "closed", label: "Closed" }, { value: "all", label: "All" }]} />}</Field>
            <Field label="Severity">{(id) => <Select id={id} value={f.severity} onChange={(e) => set("severity", e.target.value)} options={SEVERITIES} placeholder="All severities" />}</Field>
            <Field label="Category">{(id) => <Select id={id} value={f.category} onChange={(e) => set("category", e.target.value)} options={CATEGORIES.map((c) => ({ value: c, label: titleCase(c) }))} placeholder="All categories" />}</Field>
            <Field label="Source">{(id) => <Select id={id} value={f.source} onChange={(e) => set("source", e.target.value)} options={SOURCES} placeholder="All sources" />}</Field>
            <Field label="Search (server)">{(id) => <Input id={id} value={f.q} onChange={(e) => set("q", e.target.value)} placeholder="ID, title, asset, owner…" />}</Field>
          </div>
          <Async state={findings}>
            {(d) => <DataTable rows={d.items} columns={cols} rowKey={(x) => x.id} onRowClick={(x) => setOpenId(x.id)} searchable={false} empty="No findings match these filters" initialSort={{ key: "severity", dir: "asc" }} />}
          </Async>
        </Card>
      </div>

      {openId && <FindingDrawer id={openId} onClose={() => setOpenId(null)} onChanged={reloadAll} />}
      {creating && <NewFindingDrawer onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); reloadAll(); setOpenId(id); }} />}
    </div>
  );
}

function FindingDrawer({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const state = useApi<FindingDetail>(`/findings/${id}`);
  return (
    <Drawer open onClose={onClose} width="max-w-3xl" title={state.data?.finding.title || `Finding ${id}`} subtitle={<span className="font-mono">{id}{state.data ? ` · ${state.data.finding.source}` : ""}</span>}>
      <Async state={state}>{(d) => <FindingBody d={d} onChanged={() => { state.reload(); onChanged(); }} />}</Async>
    </Drawer>
  );
}

function FindingBody({ d, onChanged }: { d: FindingDetail; onChanged: () => void }) {
  const f = d.finding;
  const { can, session } = useSession();
  const canWrite = can("findings:write");
  const canRem = can("remediation:write");
  const users = useApi<{ items: { id: string; name: string; status?: string }[] }>("/users");
  const { pending, run } = useAction();
  const [owner, setOwner] = useState(f.owner || "");
  const [severity, setSeverity] = useState(f.severity);
  const [note, setNote] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [evMode, setEvMode] = useState<"existing" | "new">("new");
  const [evId, setEvId] = useState("");
  const [evTitle, setEvTitle] = useState("");
  const [evDesc, setEvDesc] = useState("");
  const evidenceList = useApi<{ items: { id: string; title: string }[] }>(canWrite && evMode === "existing" ? "/evidence" : null);
  const [remTitle, setRemTitle] = useState(f.remediation ? f.remediation.slice(0, 500) : "");
  const [remOwner, setRemOwner] = useState(f.owner || session?.user?.name || "");
  const userOpts = useMemo(() => {
    const names = [...new Set((users.data?.items || []).filter((u) => u.status !== "disabled").map((u) => u.name))];
    if (f.owner && !names.includes(f.owner)) names.unshift(f.owner);
    return names;
  }, [users.data, f.owner]);
  const why = canWrite ? undefined : "Requires findings:write";
  const patch = (body: Record<string, unknown>, success: string, after?: () => void) => run(() => api.patch(`/findings/${f.id}`, body), { success, onDone: () => { after?.(); onChanged(); } });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2"><Badge>{f.severity}</Badge><Badge>{f.status}</Badge><Badge tone="neutral">{titleCase(f.category)}</Badge><Badge tone="info">{f.source}</Badge></div>
      <p className="whitespace-pre-wrap text-sm text-fg">{f.description}</p>
      <KV rows={[
        ["Asset", f.assetId ? <Ref type="asset" id={f.assetId} label={d.asset?.name ? `${d.asset.name} · ${TYPE_LABEL[d.asset.type] || d.asset.type}` : f.assetId} /> : "—"],
        ["Policy", f.policyId ? <Ref type="policy" id={f.policyId} /> : "—"],
        ["Owner", f.owner || "Unassigned"], ["Detected", fmtDateTime(f.detectedAt)], ["Closed", fmtDateTime(f.closedAt)],
        ["Check key", f.checkKey ? <span className="font-mono text-xs">{f.checkKey}</span> : "—"], ["Correlation", f.correlationId ? <span className="font-mono text-xs">{f.correlationId}</span> : "—"],
        ["Remediation guidance", f.remediation || "—"],
      ]} />
      <section>
        <h3 className="label mb-2">Controls</h3>
        <div className="flex flex-wrap gap-1.5">{(f.controlIds || []).map((c) => <Ref key={c} type="control" id={c} />)}{!f.controlIds?.length && <span className="text-sm text-fg-muted">No mapped controls</span>}</div>
      </section>

      {!canWrite && <Notice>Your role can view this finding but cannot change it (requires findings:write).</Notice>}

      <section className="rounded-lg border border-line bg-ink-800/40 p-4">
        <h3 className="mb-3 text-sm font-semibold text-white">Triage</h3>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="flex items-end gap-2">
            <Field label="Owner" className="flex-1">{(id) => <Select id={id} value={owner} disabled={!canWrite} onChange={(e) => setOwner(e.target.value)} options={userOpts} placeholder="Unassigned" />}</Field>
            <Button size="sm" disabled={!canWrite || owner === (f.owner || "")} title={why} loading={pending} onClick={() => patch({ owner: owner || null }, owner ? `Assigned to ${owner}` : "Owner cleared")}>Assign</Button>
          </div>
          <div className="flex items-end gap-2">
            <Field label="Severity" className="flex-1">{(id) => <Select id={id} value={severity} disabled={!canWrite} onChange={(e) => setSeverity(e.target.value)} options={SEVERITIES} />}</Field>
            <Button size="sm" disabled={!canWrite || severity === f.severity} title={why} loading={pending} onClick={() => patch({ severity }, `Severity set to ${severity}`)}>Update</Button>
          </div>
        </div>
        <div className="mt-4 space-y-2">
          <Field label={f.status === "closed" ? "Reopen note" : "Status note (required to close)"}>{(id) => <Textarea id={id} value={statusNote} disabled={!canWrite} maxLength={2000} onChange={(e) => setStatusNote(e.target.value)} className="min-h-16" placeholder={f.status === "closed" ? "Why is this being reopened?" : "Resolution, verification or rationale…"} />}</Field>
          <div className="flex flex-wrap gap-2">
            {f.status === "open" && <Button size="sm" disabled={!canWrite} title={why} loading={pending} onClick={() => patch({ status: "in_progress", ...(statusNote.trim() ? { note: statusNote.trim() } : {}) }, "Moved to in progress", () => setStatusNote(""))}>Move to in progress</Button>}
            {f.status !== "closed" && <Button size="sm" variant="danger" disabled={!canWrite || !statusNote.trim()} title={!canWrite ? why : !statusNote.trim() ? "A closing note is required" : undefined} loading={pending} onClick={() => patch({ status: "closed", note: statusNote.trim() }, "Finding closed", () => setStatusNote(""))}>Close finding</Button>}
            {f.status === "closed" && <Button size="sm" disabled={!canWrite} title={why} loading={pending} onClick={() => patch({ status: "open", ...(statusNote.trim() ? { note: statusNote.trim() } : {}) }, "Finding reopened", () => setStatusNote(""))}>Reopen</Button>}
          </div>
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-lg border border-line bg-ink-800/40 p-4">
          <h3 className="mb-3 text-sm font-semibold text-white">Annotate</h3>
          <Field label="Note">{(id) => <Textarea id={id} value={note} disabled={!canWrite} maxLength={2000} onChange={(e) => setNote(e.target.value)} className="min-h-16" />}</Field>
          <div className="mt-2 flex justify-end"><Button size="sm" disabled={!canWrite || !note.trim()} title={why} loading={pending} onClick={() => run(() => api.post(`/findings/${f.id}/notes`, { body: note.trim() }), { success: "Note added", onDone: () => { setNote(""); onChanged(); } })}>Add note</Button></div>
        </section>
        <section className="rounded-lg border border-line bg-ink-800/40 p-4">
          <h3 className="mb-3 text-sm font-semibold text-white">Attach evidence</h3>
          <div role="radiogroup" aria-label="Evidence source" className="mb-3 flex gap-3 text-xs">
            <label className="flex items-center gap-1.5"><input type="radio" className="accent-cyan" checked={evMode === "new"} onChange={() => setEvMode("new")} disabled={!canWrite} />New analyst note</label>
            <label className="flex items-center gap-1.5"><input type="radio" className="accent-cyan" checked={evMode === "existing"} onChange={() => setEvMode("existing")} disabled={!canWrite} />Existing evidence</label>
          </div>
          {evMode === "existing" ? (
            <Field label="Evidence record">{(id) => <Select id={id} value={evId} disabled={!canWrite} onChange={(e) => setEvId(e.target.value)} placeholder={evidenceList.loading ? "Loading…" : "Select evidence…"} options={(evidenceList.data?.items || []).map((e) => ({ value: e.id, label: `${e.id} · ${e.title}`.slice(0, 90) }))} />}</Field>
          ) : (
            <div className="space-y-2">
              <Field label="Title">{(id) => <Input id={id} value={evTitle} disabled={!canWrite} maxLength={200} onChange={(e) => setEvTitle(e.target.value)} />}</Field>
              <Field label="Description">{(id) => <Textarea id={id} value={evDesc} disabled={!canWrite} maxLength={2000} onChange={(e) => setEvDesc(e.target.value)} className="min-h-16" />}</Field>
            </div>
          )}
          <div className="mt-2 flex justify-end">
            <Button size="sm" disabled={!canWrite || (evMode === "existing" ? !evId : !evTitle.trim())} title={why} loading={pending}
              onClick={() => run(() => api.post<{ evidenceId: string }>(`/findings/${f.id}/evidence`, evMode === "existing" ? { evidenceId: evId } : { title: evTitle.trim(), description: evDesc.trim() }), { success: (r) => `Evidence ${r.evidenceId} attached`, onDone: () => { setEvId(""); setEvTitle(""); setEvDesc(""); onChanged(); } })}>Attach</Button>
          </div>
        </section>
      </div>

      <section className="rounded-lg border border-line bg-ink-800/40 p-4">
        <h3 className="mb-3 text-sm font-semibold text-white">Remediation tasks</h3>
        {d.remediations.length ? (
          <ul className="mb-3 space-y-1.5">{d.remediations.map((r) => <li key={r.id} className="flex flex-wrap items-center gap-2 text-sm"><Ref type="remediation" id={r.id} /><span className="text-fg">{r.title}</span><span className="text-xs text-fg-muted">{r.owner}{r.dueAt ? ` · due ${fmtDateTime(r.dueAt)}` : ""}</span><Badge>{r.status}</Badge></li>)}</ul>
        ) : <p className="mb-3 text-sm text-fg-muted">No remediation tasks yet.</p>}
        <div className="grid gap-2 md:grid-cols-[2fr_1fr_auto] md:items-end">
          <Field label="Task title">{(id) => <Input id={id} value={remTitle} disabled={!canRem} maxLength={500} onChange={(e) => setRemTitle(e.target.value)} />}</Field>
          <Field label="Task owner">{(id) => <Select id={id} value={remOwner} disabled={!canRem} onChange={(e) => setRemOwner(e.target.value)} options={remOwner && !userOpts.includes(remOwner) ? [remOwner, ...userOpts] : userOpts} placeholder="Select owner…" />}</Field>
          <Button size="sm" disabled={!canRem || !remTitle.trim() || !remOwner} title={canRem ? undefined : "Requires remediation:write"} loading={pending}
            onClick={() => run(() => api.post<{ id: string }>("/remediations", { title: remTitle.trim(), findingId: f.id, owner: remOwner }), { success: (r) => `Remediation task ${r.id} created`, onDone: onChanged })}>Create task</Button>
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section>
          <h3 className="label mb-2">Evidence ({d.evidence.length})</h3>
          {d.evidence.length ? <ul className="space-y-1.5">{d.evidence.map((e) => <li key={e.id} className="flex items-start gap-2 text-sm"><Ref type="evidence" id={e.id} /><span className="text-fg-dim">{e.title}</span></li>)}</ul> : <p className="text-sm text-fg-muted">No evidence attached.</p>}
        </section>
        <section>
          <h3 className="label mb-2">Investigations ({d.investigations.length})</h3>
          {d.investigations.length ? <ul className="space-y-1.5">{d.investigations.map((i) => <li key={i.id} className="flex items-start gap-2 text-sm"><Ref type="investigation" id={i.id} /><span className="text-fg-dim">{i.title}</span></li>)}</ul> : <p className="text-sm text-fg-muted">Not linked to an investigation.</p>}
        </section>
      </div>

      <section>
        <h3 className="label mb-3">Activity</h3>
        <Timeline items={d.activities.map((a) => ({ at: a.createdAt, title: <span><Badge tone="neutral">{a.kind}</Badge> <span className="ml-1">{a.body}</span></span>, body: a.actor, tone: a.kind === "status" ? "info" : a.kind === "severity" ? "warn" : a.kind === "evidence" ? "ok" : "neutral" }))} />
      </section>
    </div>
  );
}

function NewFindingDrawer({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const assets = useApi<{ items: { id: string; name: string; type: string }[] }>("/assets");
  const users = useApi<{ items: { name: string }[] }>("/users");
  const { pending, run } = useAction();
  const [v, setV] = useState({ assetId: "", severity: "MEDIUM", category: "", title: "", description: "", remediation: "", owner: "", controlIds: "", policyId: "" });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));
  const invalid = !v.category ? "Category is required" : !v.title.trim() ? "Title is required" : !v.description.trim() ? "Description is required" : null;
  const submit = () => run(() => api.post<{ id: string }>("/findings", {
    severity: v.severity, category: v.category, title: v.title.trim(), description: v.description.trim(), remediation: v.remediation.trim(),
    controlIds: v.controlIds.split(/[,\n]/).map((s) => s.trim()).filter(Boolean),
    ...(v.assetId ? { assetId: v.assetId } : {}), ...(v.owner ? { owner: v.owner } : {}), ...(v.policyId.trim() ? { policyId: v.policyId.trim() } : {}),
  }), { success: (r) => `Finding ${r.id} created`, onDone: (r) => onCreated(r.id) });
  return (
    <Drawer open onClose={onClose} title="New finding" subtitle="Manually record a security finding" width="max-w-xl"
      footer={<><span className="mr-auto self-center text-xs text-fg-muted">{invalid}</span><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={pending} disabled={!!invalid} onClick={submit}>Create finding</Button></>}>
      <div className="space-y-3">
        <Field label="Asset">{(id) => <Select id={id} value={v.assetId} onChange={set("assetId")} placeholder={assets.loading ? "Loading…" : "No specific asset"} options={(assets.data?.items || []).map((a) => ({ value: a.id, label: `${a.name} · ${TYPE_LABEL[a.type] || a.type} (${a.id})` }))} />}</Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Severity (required)">{(id) => <Select id={id} value={v.severity} onChange={set("severity")} options={SEVERITIES} />}</Field>
          <Field label="Category (required)">{(id) => <Select id={id} value={v.category} onChange={set("category")} placeholder="Select…" options={CATEGORIES.map((c) => ({ value: c, label: titleCase(c) }))} />}</Field>
        </div>
        <Field label="Title (required)">{(id) => <Input id={id} value={v.title} maxLength={200} onChange={set("title")} />}</Field>
        <Field label="Description (required)">{(id) => <Textarea id={id} value={v.description} maxLength={2000} onChange={set("description")} />}</Field>
        <Field label="Remediation guidance">{(id) => <Textarea id={id} value={v.remediation} maxLength={2000} onChange={set("remediation")} className="min-h-16" />}</Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Owner">{(id) => <Select id={id} value={v.owner} onChange={set("owner")} placeholder="Unassigned" options={[...new Set((users.data?.items || []).map((u) => u.name))]} />}</Field>
          <Field label="Policy ID">{(id) => <Input id={id} value={v.policyId} maxLength={64} onChange={set("policyId")} placeholder="e.g. POL-…" />}</Field>
        </div>
        <Field label="Control IDs" hint="Comma or newline separated, e.g. NIST-800-53:AC-6">{(id) => <Input id={id} value={v.controlIds} onChange={set("controlIds")} />}</Field>
      </div>
    </Drawer>
  );
}
