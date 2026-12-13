import { useMemo, useState } from "react";
import { Download, Pencil, Plus } from "lucide-react";
import { api } from "../lib/api";
import { useAction, useApi } from "../lib/hooks";
import { useSession } from "../lib/session";
import { fmtDate } from "../lib/format";
import { toCsv, download } from "../lib/export";
import { Async, Badge, Button, Card, DataTable, Drawer, Field, Input, MultiCheck, Notice, PageHeader, Select, Tabs, Textarea, cx, type Column } from "../components/ui";
import { Ref } from "../components/Inspector";

type Risk = {
  id: string; title: string; description: string; category: string; likelihood: number; impact: number; residualLikelihood: number; residualImpact: number;
  treatment: string; owner: string; status: string; businessUnit: string; assetIds: string[]; controlIds: string[]; updatedAt: string;
};
type Form = Omit<Risk, "id" | "updatedAt">;
const EMPTY: Form = { title: "", description: "", category: "", likelihood: 3, impact: 3, residualLikelihood: 2, residualImpact: 2, treatment: "mitigate", owner: "", status: "open", businessUnit: "", assetIds: [], controlIds: [] };
const LEVELS = [1, 2, 3, 4, 5];
const LEVEL_LABEL = ["", "Rare", "Unlikely", "Possible", "Likely", "Almost certain"];
const IMPACT_LABEL = ["", "Minimal", "Minor", "Moderate", "Major", "Severe"];

const tone = (s: number) => (s >= 15 ? "crit" : s >= 8 ? "warn" : "ok");
const CELL: Record<string, string> = { crit: "bg-crit/20 border-crit/40", warn: "bg-warn/15 border-warn/35", ok: "bg-ok/10 border-ok/30" };
const ScoreBadge = ({ s }: { s: number }) => <Badge tone={tone(s)} title={s >= 15 ? "Critical band (≥15)" : s >= 8 ? "Elevated band (8–14)" : "Low band (<8)"}>{String(s)}</Badge>;

export default function RiskRegister() {
  const state = useApi<{ items: Risk[] }>("/risks");
  const { can } = useSession();
  const canWrite = can("governance:write");
  const [mode, setMode] = useState<"inherent" | "residual">("inherent");
  const [status, setStatus] = useState("");
  const [bu, setBu] = useState("");
  const [editing, setEditing] = useState<Risk | "new" | null>(null);

  const all = state.data?.items ?? [];
  const bus = useMemo(() => [...new Set(all.map((r) => r.businessUnit))].sort(), [all]);
  const rows = all.filter((r) => (!status || r.status === status) && (!bu || r.businessUnit === bu));

  const exportCsv = () => download(`risk-register-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(
    ["ID", "Title", "Category", "Business unit", "Owner", "Likelihood", "Impact", "Inherent score", "Residual likelihood", "Residual impact", "Residual score", "Treatment", "Status", "Controls", "Assets", "Updated"],
    rows.map((r) => [r.id, r.title, r.category, r.businessUnit, r.owner, r.likelihood, r.impact, r.likelihood * r.impact, r.residualLikelihood, r.residualImpact, r.residualLikelihood * r.residualImpact, r.treatment, r.status, (r.controlIds || []).join("; "), (r.assetIds || []).join("; "), r.updatedAt]),
  ), "text/csv;charset=utf-8");

  const columns: Column<Risk>[] = [
    { key: "id", header: "ID", render: (r) => <span className="font-mono text-xs text-cyan">{r.id}</span> },
    { key: "title", header: "Title", render: (r) => <div className="max-w-xs"><div className="text-fg">{r.title}</div>{r.description && <div className="line-clamp-2 text-xs text-fg-muted">{r.description}</div>}</div> },
    { key: "category", header: "Category" },
    { key: "businessUnit", header: "BU" },
    { key: "owner", header: "Owner" },
    { key: "inherent", header: "Inherent", sort: (r) => r.likelihood * r.impact, render: (r) => <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-xs text-fg-dim">{r.likelihood}×{r.impact}=<ScoreBadge s={r.likelihood * r.impact} /></span> },
    { key: "residual", header: "Residual", sort: (r) => r.residualLikelihood * r.residualImpact, render: (r) => <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-xs text-fg-dim">{r.residualLikelihood}×{r.residualImpact}=<ScoreBadge s={r.residualLikelihood * r.residualImpact} /></span> },
    { key: "treatment", header: "Treatment", render: (r) => <Badge tone="info">{r.treatment}</Badge> },
    { key: "status", header: "Status", render: (r) => <Badge>{r.status}</Badge> },
    { key: "controls", header: "Controls", search: (r) => (r.controlIds || []).join(" "), sort: (r) => (r.controlIds || []).length, render: (r) => <Chips type="control" ids={r.controlIds} /> },
    { key: "assets", header: "Assets", search: (r) => (r.assetIds || []).join(" "), sort: (r) => (r.assetIds || []).length, render: (r) => <Chips type="asset" ids={r.assetIds} /> },
    { key: "actions", header: "", render: (r) => <Button size="sm" variant="ghost" aria-label={`Edit risk ${r.id}`} title={canWrite ? "Edit risk" : "Requires governance:write permission"} disabled={!canWrite} onClick={(e) => { e.stopPropagation(); setEditing(r); }} icon={<Pencil className="size-3.5" />} /> },
  ];

  return (
    <div>
      <PageHeader eyebrow="ACCORD" title="AI Risk Register" description="Likelihood × impact scoring of AI-specific risks, before (inherent) and after (residual) control treatment, traced to controls and assets."
        actions={<>
          <Button icon={<Download className="size-4" />} onClick={exportCsv} disabled={!rows.length}>Export CSV</Button>
          <Button variant="primary" icon={<Plus className="size-4" />} disabled={!canWrite} title={canWrite ? undefined : "Requires governance:write permission"} onClick={() => setEditing("new")}>Register risk</Button>
        </>} />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Status" className="w-44">{(id) => <Select id={id} value={status} onChange={(e) => setStatus(e.target.value)} placeholder="All statuses" options={["open", "monitoring", "closed"]} />}</Field>
        <Field label="Business unit" className="w-56">{(id) => <Select id={id} value={bu} onChange={(e) => setBu(e.target.value)} placeholder="All business units" options={bus} />}</Field>
      </div>

      <Async state={state}>
        {() => (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,440px)_1fr]">
            <Card title="Risk heat map" subtitle={`${mode === "inherent" ? "Inherent" : "Residual"} likelihood × impact · ${rows.length} risk${rows.length === 1 ? "" : "s"}`}>
              <Tabs tabs={[{ id: "inherent", label: "Inherent" }, { id: "residual", label: "Residual" }]} value={mode} onChange={(v) => setMode(v as any)} />
              <HeatMap risks={rows} mode={mode} />
            </Card>
            <Card title="Register">
              <DataTable rows={rows} columns={columns} rowKey={(r) => r.id} onRowClick={canWrite ? (r) => setEditing(r) : undefined} initialSort={{ key: "inherent", dir: "desc" }} empty="No risks match the filters" pageSize={12} />
            </Card>
          </div>
        )}
      </Async>

      {editing && <RiskDrawer risk={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); state.reload(); }} />}
    </div>
  );
}

function Chips({ type, ids }: { type: string; ids: string[] }) {
  const list = ids || [];
  if (!list.length) return <span className="text-xs text-fg-muted">—</span>;
  return <div className="flex max-w-[220px] flex-wrap gap-1">{list.slice(0, 4).map((c) => <Ref key={c} type={type} id={c} />)}{list.length > 4 && <span className="text-[11px] text-fg-muted">+{list.length - 4}</span>}</div>;
}

function HeatMap({ risks, mode }: { risks: Risk[]; mode: "inherent" | "residual" }) {
  const L = (r: Risk) => (mode === "inherent" ? r.likelihood : r.residualLikelihood);
  const I = (r: Risk) => (mode === "inherent" ? r.impact : r.residualImpact);
  return (
    <div>
      <div className="flex gap-2">
        <div className="flex w-5 items-center justify-center"><span className="label -rotate-90 whitespace-nowrap">Likelihood</span></div>
        <table className="w-full table-fixed border-separate border-spacing-1" aria-label={`${mode} risk heat map, likelihood rows by impact columns`}>
          <tbody>
            {[...LEVELS].reverse().map((l) => (
              <tr key={l}>
                <th scope="row" className="w-8 pr-1 text-right font-mono text-[11px] font-normal text-fg-muted" title={LEVEL_LABEL[l]}>{l}</th>
                {LEVELS.map((i) => {
                  const s = l * i;
                  const here = risks.filter((r) => L(r) === l && I(r) === i);
                  return (
                    <td key={i} className={cx("h-16 rounded border p-1 align-top", CELL[tone(s)])} title={`Likelihood ${l} (${LEVEL_LABEL[l]}) × Impact ${i} (${IMPACT_LABEL[i]}) = ${s}`}>
                      <div className="flex h-full flex-col">
                        <span className="font-mono text-[10px] text-fg-muted">{s}</span>
                        <div className="mt-0.5 flex flex-wrap gap-0.5">
                          {here.slice(0, 3).map((r) => <span key={r.id} title={r.title} className="max-w-full truncate rounded bg-ink-950/70 px-1 font-mono text-[9.5px] leading-4 text-fg">{r.id.replace(/^RSK-?/, "")}</span>)}
                          {here.length > 3 && <span className="font-mono text-[9.5px] text-fg-dim">+{here.length - 3}</span>}
                        </div>
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr>
              <td />
              {LEVELS.map((i) => <th key={i} scope="col" className="pt-1 text-center font-mono text-[11px] font-normal text-fg-muted" title={IMPACT_LABEL[i]}>{i}</th>)}
            </tr>
          </tbody>
        </table>
      </div>
      <div className="mt-1 text-center"><span className="label">Impact</span></div>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-fg-muted">
        <span className="inline-flex items-center gap-1.5"><span className={cx("size-3 rounded border", CELL.crit)} />Score ≥15 critical</span>
        <span className="inline-flex items-center gap-1.5"><span className={cx("size-3 rounded border", CELL.warn)} />8–14 elevated</span>
        <span className="inline-flex items-center gap-1.5"><span className={cx("size-3 rounded border", CELL.ok)} />&lt;8 low</span>
        <span>Chips show risk IDs (prefix omitted); hover for title.</span>
      </div>
    </div>
  );
}

function RiskDrawer({ risk, onClose, onSaved }: { risk: Risk | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<Form>(risk ? { title: risk.title, description: risk.description || "", category: risk.category, likelihood: risk.likelihood, impact: risk.impact, residualLikelihood: risk.residualLikelihood, residualImpact: risk.residualImpact, treatment: risk.treatment, owner: risk.owner, status: risk.status, businessUnit: risk.businessUnit, assetIds: risk.assetIds || [], controlIds: risk.controlIds || [] } : EMPTY);
  const controls = useApi<{ items: { id: string; framework: string; ref: string; title: string }[] }>("/controls");
  const assets = useApi<{ items: { id: string; name: string; type: string }[] }>("/assets");
  const { pending, run } = useAction();
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));
  const missing = !f.title.trim() || !f.category.trim() || !f.owner.trim() || !f.businessUnit.trim();
  const save = () => run(() => (risk ? api.patch(`/risks/${risk.id}`, f) : api.post("/risks", f)), { success: risk ? `Risk ${risk.id} updated` : "Risk registered", onDone: onSaved });
  const lvlOpts = LEVELS.map((v) => ({ value: String(v), label: `${v}` }));
  const num = (k: "likelihood" | "impact" | "residualLikelihood" | "residualImpact", label: string, names: string[]) => (
    <Field label={label}>{(id) => <Select id={id} value={String(f[k])} onChange={(e) => set(k, Number(e.target.value))} options={lvlOpts.map((o) => ({ ...o, label: `${o.value} — ${names[Number(o.value)]}` }))} />}</Field>
  );
  return (
    <Drawer open onClose={onClose} title={risk ? `Edit ${risk.id}` : "Register AI risk"} subtitle="Scores use a 1–5 scale; score = likelihood × impact."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={pending} disabled={missing} title={missing ? "Title, category, owner and business unit are required" : undefined} onClick={save}>{risk ? "Save changes" : "Register risk"}</Button></>}>
      <div className="space-y-4">
        <Field label="Title *">{(id) => <Input id={id} value={f.title} maxLength={200} onChange={(e) => set("title", e.target.value)} />}</Field>
        <Field label="Description">{(id) => <Textarea id={id} value={f.description} maxLength={2000} onChange={(e) => set("description", e.target.value)} className="font-sans" />}</Field>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Category *">{(id) => <Input id={id} value={f.category} maxLength={60} placeholder="e.g. Prompt injection" onChange={(e) => set("category", e.target.value)} />}</Field>
          <Field label="Owner *">{(id) => <Input id={id} value={f.owner} maxLength={100} onChange={(e) => set("owner", e.target.value)} />}</Field>
          <Field label="Business unit *">{(id) => <Input id={id} value={f.businessUnit} maxLength={100} onChange={(e) => set("businessUnit", e.target.value)} />}</Field>
        </div>
        <fieldset className="rounded-md border border-line p-3">
          <legend className="label px-1">Inherent risk · score <span className="font-mono text-white">{f.likelihood * f.impact}</span></legend>
          <div className="grid gap-3 md:grid-cols-2">{num("likelihood", "Likelihood", LEVEL_LABEL)}{num("impact", "Impact", IMPACT_LABEL)}</div>
        </fieldset>
        <fieldset className="rounded-md border border-line p-3">
          <legend className="label px-1">Residual risk · score <span className="font-mono text-white">{f.residualLikelihood * f.residualImpact}</span></legend>
          <div className="grid gap-3 md:grid-cols-2">{num("residualLikelihood", "Residual likelihood", LEVEL_LABEL)}{num("residualImpact", "Residual impact", IMPACT_LABEL)}</div>
        </fieldset>
        {f.residualLikelihood * f.residualImpact > f.likelihood * f.impact && <Notice tone="warn">Residual score is higher than inherent score. Check the treatment assumptions.</Notice>}
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Treatment">{(id) => <Select id={id} value={f.treatment} onChange={(e) => set("treatment", e.target.value)} options={["mitigate", "accept", "transfer", "avoid"]} />}</Field>
          <Field label="Status">{(id) => <Select id={id} value={f.status} onChange={(e) => set("status", e.target.value)} options={["open", "monitoring", "closed"]} />}</Field>
        </div>
        <div>
          <div className="mb-1.5 text-xs font-medium text-fg-dim">Mitigating controls ({f.controlIds.length})</div>
          <Async state={controls}>{(d) => <MultiCheck options={d.items.map((c) => ({ value: c.id, label: `${c.ref} — ${c.title}`, hint: c.framework }))} value={f.controlIds} onChange={(v) => set("controlIds", v)} />}</Async>
        </div>
        <div>
          <div className="mb-1.5 text-xs font-medium text-fg-dim">Affected assets ({f.assetIds.length})</div>
          <Async state={assets}>{(d) => <MultiCheck options={d.items.map((a) => ({ value: a.id, label: a.name, hint: a.type }))} value={f.assetIds} onChange={(v) => set("assetIds", v)} />}</Async>
        </div>
        {risk && <p className="text-[11px] text-fg-muted">Last updated {fmtDate(risk.updatedAt)}. Changes are written to the audit log.</p>}
      </div>
    </Drawer>
  );
}
