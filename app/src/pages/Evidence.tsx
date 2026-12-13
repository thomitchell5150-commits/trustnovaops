import { useMemo, useState } from "react";
import { BarChart, Bar } from "recharts";
import { Download, Link2, Lock, Plus } from "lucide-react";
import { api, qs } from "../lib/api";
import { useAction, useApi } from "../lib/hooks";
import { useSession } from "../lib/session";
import { fmtDateTime, titleCase } from "../lib/format";
import { toCsv, download } from "../lib/export";
import { Async, Badge, Button, Card, DataTable, Drawer, Empty, Field, Input, Modal, MultiCheck, Notice, PageHeader, Select, SimBadge, Textarea, type Column } from "../components/ui";
import { Ref, useInspector } from "../components/Inspector";
import { AXIS, ChartBox, Grid, SERIES, Tooltip, XAxis, YAxis, tip } from "../components/charts";

type Ev = { id: string; title: string; type: string; sourceSystem: string; description: string; sha256: string; correlationId: string | null; collectedBy: string; collectedAt: string; simulated: boolean; links: { type: string; id: string }[] };
type Opt = { id: string; name?: string; title?: string; ref?: string; framework?: string; type?: string };
const NEW_TYPES = ["attestation", "document", "configuration", "screenshot", "analyst_note", "assessment"] as const;
const LINK_TYPES = ["control", "asset", "finding", "risk"] as const;

export default function Evidence() {
  const [type, setType] = useState("");
  const [source, setSource] = useState("");
  const [control, setControl] = useState("");
  const [q, setQ] = useState("");
  const [qApplied, setQApplied] = useState("");
  const all = useApi<{ items: Ev[]; total: number }>("/evidence");
  const state = useApi<{ items: Ev[]; total: number }>(`/evidence${qs({ type, source, control, q: qApplied })}`);
  const controls = useApi<{ items: Opt[] }>("/controls");
  const { can } = useSession();
  const canWrite = can("evidence:write");
  const inspect = useInspector();
  const [adding, setAdding] = useState(false);
  const [linking, setLinking] = useState<Ev | null>(null);
  const reload = () => { state.reload(); all.reload(); };

  const types = useMemo(() => [...new Set((all.data?.items ?? []).map((e) => e.type))].sort(), [all.data]);
  const sources = useMemo(() => [...new Set((all.data?.items ?? []).map((e) => e.sourceSystem))].sort(), [all.data]);
  const breakdown = useMemo(() => {
    const m = new Map<string, number>();
    (all.data?.items ?? []).forEach((e) => m.set(e.type, (m.get(e.type) || 0) + 1));
    return [...m.entries()].map(([k, v]) => ({ type: k, label: titleCase(k), count: v })).sort((a, b) => b.count - a.count);
  }, [all.data]);

  const rows = state.data?.items ?? [];
  const exportCsv = () => download(`evidence-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(
    ["Evidence ID", "Title", "Type", "Source system", "Collected at", "Collected by", "SHA-256", "Correlation ID", "Simulated", "Links"],
    rows.map((e) => [e.id, e.title, e.type, e.sourceSystem, e.collectedAt, e.collectedBy, e.sha256, e.correlationId || "", e.simulated ? "yes" : "no", e.links.map((l) => `${l.type}:${l.id}`).join("; ")]),
  ), "text/csv;charset=utf-8");

  const columns: Column<Ev>[] = [
    { key: "id", header: "ID", render: (e) => <span className="whitespace-nowrap font-mono text-xs text-cyan">{e.id}</span> },
    { key: "title", header: "Title", render: (e) => <div className="max-w-sm"><div className="flex flex-wrap items-center gap-1.5 text-fg">{e.title}{e.simulated && <SimBadge />}</div><div className="truncate font-mono text-[10.5px] text-fg-muted" title={`SHA-256 ${e.sha256}`}>sha256:{e.sha256.slice(0, 16)}…</div></div> },
    { key: "type", header: "Type", render: (e) => <Badge tone="info">{e.type}</Badge> },
    { key: "sourceSystem", header: "Source", render: (e) => <span className="font-mono text-xs">{e.sourceSystem}</span> },
    { key: "collectedAt", header: "Collected", render: (e) => <span className="whitespace-nowrap text-xs">{fmtDateTime(e.collectedAt)}</span> },
    { key: "collectedBy", header: "Collected by" },
    { key: "links", header: "Links", className: "text-right", sort: (e) => e.links.length, search: (e) => e.links.map((l) => l.id).join(" "), render: (e) => <span className="font-mono tabular-nums" title={e.links.map((l) => `${l.type}:${l.id}`).join("\n") || "No links"}>{e.links.length}</span> },
    { key: "actions", header: "", render: (e) => <Button size="sm" variant="ghost" icon={<Link2 className="size-3.5" />} disabled={!canWrite} title={canWrite ? "Link evidence to a record" : "Requires evidence:write permission"} aria-label={`Link evidence ${e.id}`} onClick={(ev) => { ev.stopPropagation(); setLinking(e); }}>Link</Button> },
  ];

  return (
    <div>
      <PageHeader eyebrow="ACCORD" title="Evidence Repository" description="Append-only evidence collected from SENTINEL, WARDEN, NOVA, testing and analysts, each record hashed for integrity and linked to controls, assets, findings and risks."
        actions={<>
          <Button icon={<Download className="size-4" />} onClick={exportCsv} disabled={!rows.length}>Export CSV</Button>
          <Button variant="primary" icon={<Plus className="size-4" />} disabled={!canWrite} title={canWrite ? undefined : "Requires evidence:write permission"} onClick={() => setAdding(true)}>Add evidence</Button>
        </>} />

      <div className="mb-5">
        <Notice><span className="inline-flex items-center gap-1.5 font-semibold"><Lock className="size-3.5" aria-hidden />Append-only.</span> Evidence cannot be edited or deleted; new information is added as a new record or link. Each record stores a SHA-256 hash of its content, recomputed when inspected to verify integrity. Evidence supports but does not by itself prove compliance.</Notice>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <Card>
          <form className="mb-3 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); setQApplied(q.trim()); }}>
            <Field label="Search" className="min-w-52 flex-1 md:max-w-xs">{(id) => <Input id={id} value={q} placeholder="ID, title, description — press Enter" onChange={(e) => setQ(e.target.value)} onBlur={() => setQApplied(q.trim())} />}</Field>
            <Field label="Type" className="w-44">{(id) => <Select id={id} value={type} onChange={(e) => setType(e.target.value)} placeholder="All types" options={types} />}</Field>
            <Field label="Source system" className="w-44">{(id) => <Select id={id} value={source} onChange={(e) => setSource(e.target.value)} placeholder="All sources" options={sources} />}</Field>
            <Field label="Control" className="w-56">{(id) => <Select id={id} value={control} onChange={(e) => setControl(e.target.value)} placeholder="Any control" options={(controls.data?.items ?? []).map((c) => ({ value: c.id, label: `${c.framework} ${c.ref}` }))} />}</Field>
          </form>
          <Async state={state}>
            {(d) => (
              <>
                {d.total > d.items.length && <p className="mb-2 text-xs text-fg-muted">Showing the {d.items.length} most recent of {d.total} matching records.</p>}
                <DataTable rows={d.items} columns={columns} rowKey={(e) => e.id} searchable={false} onRowClick={(e) => inspect("evidence", e.id)} empty="No evidence matches the filters" pageSize={20} initialSort={{ key: "collectedAt", dir: "desc" }} />
              </>
            )}
          </Async>
        </Card>

        <Card title="Evidence by type" subtitle={all.data ? `${all.data.total} records` : undefined}>
          <Async state={all}>
            {() => breakdown.length ? (
              <ChartBox height={Math.max(200, breakdown.length * 30 + 40)} label={`Evidence count by type: ${breakdown.map((b) => `${b.label} ${b.count}`).join(", ")}`}>
                <BarChart data={breakdown} layout="vertical" margin={{ left: 4, right: 16, top: 4, bottom: 4 }}>
                  <Grid />
                  <XAxis type="number" allowDecimals={false} {...AXIS} />
                  <YAxis type="category" dataKey="label" width={120} {...AXIS} />
                  <Tooltip {...tip} formatter={(v: any) => [v, "Records"]} />
                  <Bar dataKey="count" name="Records" fill={SERIES[0]} radius={[0, 4, 4, 0]} barSize={12} />
                </BarChart>
              </ChartBox>
            ) : <Empty title="No evidence yet" />}
          </Async>
        </Card>
      </div>

      {adding && <AddEvidence controls={controls.data?.items ?? []} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); reload(); }} />}
      {linking && <LinkEvidence ev={linking} controls={controls.data?.items ?? []} onClose={() => setLinking(null)} onSaved={() => { setLinking(null); reload(); }} />}
    </div>
  );
}

function AddEvidence({ controls, onClose, onSaved }: { controls: Opt[]; onClose: () => void; onSaved: () => void }) {
  const assets = useApi<{ items: Opt[] }>("/assets");
  const [f, setF] = useState({ title: "", type: "attestation" as string, description: "", content: "{\n  \n}", controlIds: [] as string[], assetIds: [] as string[] });
  const { pending, run } = useAction();
  const parsed = useMemo(() => {
    const raw = f.content.trim();
    if (!raw) return { ok: true as const, value: {} };
    try {
      const v = JSON.parse(raw);
      if (!v || typeof v !== "object" || Array.isArray(v)) return { ok: false as const, error: "Content must be a JSON object, e.g. {\"key\": \"value\"}" };
      return { ok: true as const, value: v as Record<string, unknown> };
    } catch (e: any) { return { ok: false as const, error: `Invalid JSON: ${e.message}` }; }
  }, [f.content]);
  const invalid = !f.title.trim() || !parsed.ok;
  const save = () => {
    if (!parsed.ok) return;
    run(() => api.post<{ id: string }>("/evidence", { title: f.title.trim(), type: f.type, description: f.description, content: parsed.value, controlIds: f.controlIds, assetIds: f.assetIds }), { success: (r) => `Evidence ${r.id} recorded`, onDone: onSaved });
  };
  return (
    <Drawer open onClose={onClose} title="Add evidence" subtitle="Recorded by ACCORD as an append-only, SHA-256 hashed record attributed to you."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={pending} disabled={invalid} title={invalid ? "Title and valid JSON content are required" : undefined} onClick={save}>Record evidence</Button></>}>
      <div className="space-y-4">
        <Field label="Title *">{(id) => <Input id={id} value={f.title} maxLength={200} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>
        <Field label="Type">{(id) => <Select id={id} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} options={[...NEW_TYPES]} />}</Field>
        <Field label="Description">{(id) => <Textarea id={id} value={f.description} maxLength={4000} className="font-sans" onChange={(e) => setF({ ...f, description: e.target.value })} />}</Field>
        <Field label="Content (JSON object)" hint={parsed.ok ? "Hashed with SHA-256 at collection. Do not include secrets or credentials." : undefined}>
          {(id) => <>
            <Textarea id={id} value={f.content} spellCheck={false} aria-invalid={!parsed.ok} aria-describedby={!parsed.ok ? `${id}-err` : undefined} className="min-h-36" onChange={(e) => setF({ ...f, content: e.target.value })} />
            {!parsed.ok && <p id={`${id}-err`} role="alert" className="text-[11px] text-red-300">{parsed.error}</p>}
          </>}
        </Field>
        <div>
          <div className="mb-1.5 text-xs font-medium text-fg-dim">Controls ({f.controlIds.length}/30)</div>
          {controls.length ? <MultiCheck options={controls.map((c) => ({ value: c.id, label: `${c.ref} — ${c.title}`, hint: c.framework }))} value={f.controlIds} onChange={(v) => setF({ ...f, controlIds: v.slice(0, 30) })} /> : <p className="text-xs text-fg-muted">No controls loaded.</p>}
        </div>
        <div>
          <div className="mb-1.5 text-xs font-medium text-fg-dim">Assets ({f.assetIds.length}/30)</div>
          <Async state={assets}>{(d) => <MultiCheck options={d.items.map((a) => ({ value: a.id, label: a.name || a.id, hint: a.type }))} value={f.assetIds} onChange={(v) => setF({ ...f, assetIds: v.slice(0, 30) })} />}</Async>
        </div>
        <Notice tone="warn">Once recorded, evidence cannot be edited or deleted.</Notice>
      </div>
    </Drawer>
  );
}

function LinkEvidence({ ev, controls, onClose, onSaved }: { ev: Ev; controls: Opt[]; onClose: () => void; onSaved: () => void }) {
  const [type, setType] = useState<(typeof LINK_TYPES)[number]>("control");
  const [target, setTarget] = useState("");
  const assets = useApi<{ items: Opt[] }>(type === "asset" ? "/assets" : null);
  const findings = useApi<{ items: Opt[] }>(type === "finding" ? "/findings" : null);
  const risks = useApi<{ items: Opt[] }>(type === "risk" ? "/risks" : null);
  const { pending, run } = useAction();
  const opts: { value: string; label: string }[] =
    type === "control" ? controls.map((c) => ({ value: c.id, label: `${c.id} — ${c.title}` }))
      : type === "asset" ? (assets.data?.items ?? []).map((a) => ({ value: a.id, label: `${a.id} — ${a.name}` }))
        : type === "finding" ? (findings.data?.items ?? []).map((x) => ({ value: x.id, label: `${x.id} — ${x.title}` }))
          : (risks.data?.items ?? []).map((r) => ({ value: r.id, label: `${r.id} — ${r.title}` }));
  const already = ev.links.some((l) => l.type === type && l.id === target);
  const save = () => run(() => api.post(`/evidence/${encodeURIComponent(ev.id)}/links`, { type, id: target }), { success: `Linked ${ev.id} to ${type} ${target}`, onDone: onSaved });
  return (
    <Modal open onClose={onClose} title={`Link evidence ${ev.id}`}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={pending} disabled={!target || already} title={already ? "Already linked" : undefined} onClick={save}>Add link</Button></>}>
      <div className="space-y-4">
        <p className="text-sm text-fg-dim">{ev.title}</p>
        {ev.links.length > 0 && <div><div className="label mb-1.5">Existing links</div><div className="flex flex-wrap gap-1">{ev.links.map((l) => ["control", "asset", "finding"].includes(l.type) ? <Ref key={`${l.type}:${l.id}`} type={l.type} id={l.id} /> : <Badge key={`${l.type}:${l.id}`}>{`${l.type}:${l.id}`}</Badge>)}</div></div>}
        <Field label="Link to">{(id) => <Select id={id} value={type} onChange={(e) => { setType(e.target.value as any); setTarget(""); }} options={LINK_TYPES.map((t) => ({ value: t, label: titleCase(t) }))} />}</Field>
        <Field label={`${titleCase(type)} *`} hint={already ? "This link already exists." : undefined}>{(id) => <Select id={id} value={target} onChange={(e) => setTarget(e.target.value)} placeholder={`Select a ${type}…`} options={opts} />}</Field>
        <p className="text-[11px] text-fg-muted">Links are additive; the evidence content and hash are unchanged.</p>
      </div>
    </Modal>
  );
}
