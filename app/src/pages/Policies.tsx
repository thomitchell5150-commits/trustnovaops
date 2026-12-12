import { Fragment, useMemo, useState } from "react";
import { Check, GitCompare, Pencil, Plus, X } from "lucide-react";
import { api } from "../lib/api";
import { useAction, useApi } from "../lib/hooks";
import { useSession } from "../lib/session";
import { fmtDate, fmtDateTime, titleCase } from "../lib/format";
import { Async, Badge, Button, Card, DataTable, Drawer, Empty, Field, Input, KV, Modal, MultiCheck, Notice, PageHeader, Select, Tabs, Textarea, Toggle, cx, type Column } from "../components/ui";
import { Ref } from "../components/Inspector";

type Decision = "ALLOW" | "REQUIRE_APPROVAL" | "DENY";
const CLASSES = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"] as const;
const DECISIONS: Decision[] = ["ALLOW", "REQUIRE_APPROVAL", "DENY"];
type Rules = {
  classificationDecisions: Record<(typeof CLASSES)[number], Decision>;
  requireVerifiedIdentity: boolean; requireApprovedModel: boolean; enforceToolAllowlist: boolean; enforceDataAuthorization: boolean;
  injectionAction: Decision; deniedOperations: string[]; approvalOperations: string[]; maxRequestChars: number; maxRequestsPerHour: number;
};
type Policy = { id: string; name: string; description: string; owner: string; status: string; version: number; rules: Rules; controlIds: string[]; updatedAt: string; updatedBy: string | null };
type PolicyRow = Policy & { versions: number; agents: { id: string; name: string }[]; decisions: { total: number; denied: number } };
type Version = { id: number; version: number; rules: Rules; changeNote: string; createdBy: string; createdAt: string };
type Exc = { id: string; policyId: string; assetId: string; justification: string; requestedBy: string; approver: string | null; status: string; expiresAt: string | null; createdAt: string };
type Detail = { policy: Policy; versions: Version[]; agents: { id: string; name: string; status?: string }[]; exceptions: Exc[] };

const FLAGS: { key: "requireVerifiedIdentity" | "requireApprovedModel" | "enforceToolAllowlist" | "enforceDataAuthorization"; label: string; hint: string }[] = [
  { key: "requireVerifiedIdentity", label: "Require verified agent identity", hint: "Unverified agents are denied." },
  { key: "requireApprovedModel", label: "Require approved model", hint: "Requests to unapproved models are denied." },
  { key: "enforceToolAllowlist", label: "Enforce tool allowlist", hint: "Tools outside the agent's allowlist are denied." },
  { key: "enforceDataAuthorization", label: "Enforce data authorization", hint: "Data sources must be authorized for the agent." },
];
const DEFAULT_RULES: Rules = {
  classificationDecisions: { PUBLIC: "ALLOW", INTERNAL: "ALLOW", CONFIDENTIAL: "REQUIRE_APPROVAL", RESTRICTED: "DENY" },
  requireVerifiedIdentity: true, requireApprovedModel: true, enforceToolAllowlist: true, enforceDataAuthorization: true,
  injectionAction: "DENY", deniedOperations: ["delete", "export_bulk"], approvalOperations: ["write", "send_external"], maxRequestChars: 8000, maxRequestsPerHour: 500,
};

/** Flattens rules into "path" -> JSON value for key-level diffs. */
function flatten(o: any, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  Object.entries(o || {}).forEach(([k, v]) => {
    const p = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) Object.assign(out, flatten(v, p));
    else out[p] = JSON.stringify(v);
  });
  return out;
}
function diffRules(prev: Rules | undefined, next: Rules) {
  const a = flatten(prev || {}), b = flatten(next);
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort().map((k) => ({ key: k, before: a[k], after: b[k] }));
}
const show = (v?: string) => (v === undefined ? "—" : v.replace(/^"|"$/g, ""));

export default function Policies() {
  const [tab, setTab] = useState("policies");
  const { can } = useSession();
  return (
    <div>
      <PageHeader eyebrow="ACCORD" title="Policies" description="Versioned runtime policies enforced by SENTINEL, and the governance record of policy exceptions." />
      <div className="mb-4">
        <Notice>SENTINEL evaluates the <strong>current version</strong> of the bound policy deterministically for every agent request and records the policy ID and version on every decision. Editing a policy creates a new immutable version and a policy-change evidence record; earlier decisions keep referencing the version that produced them.</Notice>
      </div>
      <Tabs tabs={[{ id: "policies", label: "Policies" }, { id: "exceptions", label: "Exceptions" }]} value={tab} onChange={setTab} />
      {tab === "policies" ? <PolicyList canWrite={can("policies:write")} /> : <Exceptions />}
    </div>
  );
}

// ---------------- Policies list + detail ----------------
function PolicyList({ canWrite }: { canWrite: boolean }) {
  const state = useApi<{ items: PolicyRow[] }>("/policies");
  const [selected, setSelected] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ policy: Policy | null } | null>(null);
  const sel = selected || state.data?.items[0]?.id || null;
  const detail = useApi<Detail>(sel ? `/policies/${encodeURIComponent(sel)}` : null);
  const reload = () => { state.reload(); detail.reload(); };

  const columns: Column<PolicyRow>[] = [
    { key: "id", header: "ID", render: (p) => <span className={cx("font-mono text-xs", p.id === sel ? "text-white" : "text-cyan")}>{p.id}</span> },
    { key: "name", header: "Name", render: (p) => <span className="text-fg">{p.name}</span> },
    { key: "version", header: "Ver", render: (p) => <span className="font-mono text-xs">v{p.version}</span> },
    { key: "status", header: "Status", render: (p) => <Badge>{p.status}</Badge> },
    { key: "agents", header: "Agents", sort: (p) => p.agents.length, search: (p) => p.agents.map((a) => a.name).join(" "), render: (p) => p.agents.length ? <div className="flex max-w-[180px] flex-wrap gap-1">{p.agents.slice(0, 2).map((a) => <Ref key={a.id} type="asset" id={a.id} label={a.name} />)}{p.agents.length > 2 && <span className="text-[11px] text-fg-muted">+{p.agents.length - 2}</span>}</div> : <span className="text-xs text-fg-muted">None</span> },
    { key: "decisions", header: "Decisions", sort: (p) => p.decisions.total, render: (p) => <span className="whitespace-nowrap font-mono text-xs"><span className="text-fg">{p.decisions.total}</span> <span className="text-fg-muted">/</span> <span className="text-red-300" title="Denied">{p.decisions.denied} denied</span></span> },
    { key: "controls", header: "Controls", sort: (p) => (p.controlIds || []).length, render: (p) => <span className="font-mono text-xs">{(p.controlIds || []).length}</span> },
  ];

  return (
    <>
      <div className="mb-3 flex justify-end">
        <Button variant="primary" icon={<Plus className="size-4" />} disabled={!canWrite} title={canWrite ? undefined : "Requires policies:write permission"} onClick={() => setEditor({ policy: null })}>New policy</Button>
      </div>
      <div className="grid gap-4 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <Card title="Policy catalog" subtitle="Select a policy to view rules, versions and exceptions.">
          <Async state={state}>{(d) => <DataTable rows={d.items} columns={columns} rowKey={(p) => p.id} onRowClick={(p) => setSelected(p.id)} empty="No policies defined" pageSize={10} />}</Async>
        </Card>
        {sel ? (
          <Async state={detail}>{(d) => <PolicyDetail d={d} canWrite={canWrite} onEdit={() => setEditor({ policy: d.policy })} />}</Async>
        ) : <Card><Empty title="No policy selected" /></Card>}
      </div>
      {editor && <PolicyEditor policy={editor.policy} onClose={() => setEditor(null)} onSaved={(id) => { setEditor(null); setSelected(id); reload(); }} />}
    </>
  );
}

function PolicyDetail({ d, canWrite, onEdit }: { d: Detail; canWrite: boolean; onEdit: () => void }) {
  const p = d.policy;
  const r = p.rules;
  const [diffFor, setDiffFor] = useState<number | null>(null);
  const versions = d.versions; // newest first
  return (
    <Card title={<span className="flex flex-wrap items-center gap-2">{p.name}<span className="font-mono text-xs text-fg-muted">{p.id} · v{p.version}</span><Badge>{p.status}</Badge></span>} subtitle={p.description || undefined}
      actions={<Button size="sm" icon={<Pencil className="size-3.5" />} disabled={!canWrite} title={canWrite ? "Edit creates a new version" : "Requires policies:write permission"} onClick={onEdit}>Edit</Button>}>
      <div className="space-y-5">
        <KV rows={[["Owner", p.owner], ["Updated", fmtDateTime(p.updatedAt)], ["Controls", (p.controlIds || []).length ? <div className="flex flex-wrap gap-1">{p.controlIds.map((c) => <Ref key={c} type="control" id={c} />)}</div> : "—"]]} />

        <section>
          <h3 className="label mb-2">Data classification decisions</h3>
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full text-sm">
              <thead className="bg-ink-850"><tr>{CLASSES.map((c) => <th key={c} scope="col" className="px-3 py-2 text-left"><Badge>{c}</Badge></th>)}</tr></thead>
              <tbody><tr className="bg-ink-800/40">{CLASSES.map((c) => <td key={c} className="px-3 py-2.5"><Badge>{r.classificationDecisions?.[c] || "—"}</Badge></td>)}</tr></tbody>
            </table>
          </div>
        </section>

        <div className="grid gap-4 md:grid-cols-2">
          <section>
            <h3 className="label mb-2">Enforcement</h3>
            <ul className="space-y-1.5 text-sm">
              {FLAGS.map((f) => (
                <li key={f.key} className="flex items-center justify-between gap-2">
                  <span className="text-fg-dim">{f.label}</span>
                  <Badge tone={r[f.key] ? "ok" : "neutral"}>{r[f.key] ? <><Check className="size-3" aria-hidden />On</> : <><X className="size-3" aria-hidden />Off</>}</Badge>
                </li>
              ))}
              <li className="flex items-center justify-between gap-2"><span className="text-fg-dim">Prompt injection detected</span><Badge>{r.injectionAction}</Badge></li>
            </ul>
          </section>
          <section>
            <h3 className="label mb-2">Operations & limits</h3>
            <KV rows={[
              ["Denied ops", r.deniedOperations?.length ? <div className="flex flex-wrap gap-1">{r.deniedOperations.map((o) => <Badge key={o} tone="crit">{o}</Badge>)}</div> : "—"],
              ["Approval ops", r.approvalOperations?.length ? <div className="flex flex-wrap gap-1">{r.approvalOperations.map((o) => <Badge key={o} tone="warn">{o}</Badge>)}</div> : "—"],
              ["Max request", <span className="font-mono">{r.maxRequestChars?.toLocaleString()} chars</span>],
              ["Rate limit", <span className="font-mono">{r.maxRequestsPerHour?.toLocaleString()} / hour</span>],
            ]} />
          </section>
        </div>

        <section>
          <h3 className="label mb-2">Bound agents ({d.agents.length})</h3>
          {d.agents.length ? <div className="flex flex-wrap gap-1.5">{d.agents.map((a) => <Ref key={a.id} type="asset" id={a.id} label={a.name} />)}</div> : <p className="text-xs text-fg-muted">No agents are bound to this policy. Unbound agents fail closed at SENTINEL.</p>}
        </section>

        <section>
          <h3 className="label mb-2">Version history ({versions.length})</h3>
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="bg-ink-850 font-mono text-[10.5px] uppercase tracking-wider text-fg-muted"><tr><th scope="col" className="px-3 py-2">Version</th><th scope="col" className="px-3 py-2">Change note</th><th scope="col" className="px-3 py-2">Created by</th><th scope="col" className="px-3 py-2">Created</th><th scope="col" className="px-3 py-2"><span className="sr-only">Diff</span></th></tr></thead>
              <tbody className="divide-y divide-line">
                {versions.map((v, i) => {
                  const prev = versions[i + 1];
                  const open = diffFor === v.version;
                  const changes = open ? diffRules(prev?.rules, v.rules) : [];
                  return (
                    <Fragment key={v.version}>
                      <tr className="bg-ink-800/40">
                        <td className="px-3 py-2 font-mono text-xs">v{v.version}{v.version === p.version && <Badge tone="ok" className="ml-1.5">current</Badge>}</td>
                        <td className="px-3 py-2 text-fg-dim">{v.changeNote || "—"}</td>
                        <td className="px-3 py-2 font-mono text-xs">{v.createdBy}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-xs">{fmtDateTime(v.createdAt)}</td>
                        <td className="px-3 py-2 text-right">{prev ? <Button size="sm" variant="ghost" icon={<GitCompare className="size-3.5" />} aria-expanded={open} onClick={() => setDiffFor(open ? null : v.version)}>{open ? "Hide diff" : `Diff vs v${prev.version}`}</Button> : <span className="text-[11px] text-fg-muted">Initial</span>}</td>
                      </tr>
                      {open && (
                        <tr className="bg-ink-900">
                          <td colSpan={5} className="px-3 py-3">
                            {changes.length ? (
                              <table className="w-full text-xs">
                                <caption className="mb-1.5 text-left text-fg-muted">{changes.length} rule key{changes.length === 1 ? "" : "s"} changed from v{prev!.version} to v{v.version}</caption>
                                <thead className="text-fg-muted"><tr><th scope="col" className="py-1 text-left font-normal">Key</th><th scope="col" className="py-1 text-left font-normal">v{prev!.version}</th><th scope="col" className="py-1 text-left font-normal">v{v.version}</th></tr></thead>
                                <tbody>{changes.map((c) => (
                                  <tr key={c.key} className="border-t border-line/60">
                                    <td className="py-1 pr-3 font-mono text-cyan">{c.key}</td>
                                    <td className="py-1 pr-3 font-mono text-red-300"><span className="sr-only">before: </span>− {show(c.before)}</td>
                                    <td className="py-1 font-mono text-emerald-300"><span className="sr-only">after: </span>+ {show(c.after)}</td>
                                  </tr>
                                ))}</tbody>
                              </table>
                            ) : <p className="text-xs text-fg-muted">No rule changes between v{prev!.version} and v{v.version} (metadata or controls only).</p>}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            {!versions.length && <Empty title="No versions recorded" />}
          </div>
        </section>

        <section>
          <h3 className="label mb-2">Exceptions ({d.exceptions.length})</h3>
          {d.exceptions.length ? (
            <ul className="divide-y divide-line rounded-lg border border-line">
              {d.exceptions.map((e) => (
                <li key={e.id} className="flex flex-wrap items-start justify-between gap-2 px-3 py-2 text-sm">
                  <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs text-cyan">{e.id}</span><Ref type="asset" id={e.assetId} /><Badge>{e.status}</Badge></div><p className="mt-0.5 text-xs text-fg-dim">{e.justification}</p></div>
                  <span className="text-[11px] text-fg-muted">Expires {fmtDate(e.expiresAt)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-xs text-fg-muted">No exceptions recorded for this policy.</p>}
        </section>
      </div>
    </Card>
  );
}

// ---------------- Editor ----------------
const splitOps = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

function PolicyEditor({ policy, onClose, onSaved }: { policy: Policy | null; onClose: () => void; onSaved: (id: string) => void }) {
  const init = policy?.rules || DEFAULT_RULES;
  const [name, setName] = useState(policy?.name || "");
  const [description, setDescription] = useState(policy?.description || "");
  const [status, setStatus] = useState(policy?.status || "active");
  const [rules, setRules] = useState<Rules>({ ...DEFAULT_RULES, ...init, classificationDecisions: { ...DEFAULT_RULES.classificationDecisions, ...init.classificationDecisions } });
  const [denied, setDenied] = useState((init.deniedOperations || []).join(", "));
  const [approval, setApproval] = useState((init.approvalOperations || []).join(", "));
  const [controlIds, setControlIds] = useState<string[]>(policy?.controlIds || []);
  const [changeNote, setChangeNote] = useState("");
  const controls = useApi<{ items: { id: string; framework: string; ref: string; title: string }[] }>("/controls");
  const { pending, run } = useAction();
  const set = <K extends keyof Rules>(k: K, v: Rules[K]) => setRules((r) => ({ ...r, [k]: v }));

  const deniedOps = splitOps(denied), approvalOps = splitOps(approval);
  const errors: string[] = [];
  if (!name.trim()) errors.push("Name is required.");
  if (!changeNote.trim()) errors.push("A change note is required.");
  if (!Number.isInteger(rules.maxRequestChars) || rules.maxRequestChars < 100 || rules.maxRequestChars > 100000) errors.push("Max request characters must be an integer between 100 and 100,000.");
  if (!Number.isInteger(rules.maxRequestsPerHour) || rules.maxRequestsPerHour < 1 || rules.maxRequestsPerHour > 100000) errors.push("Max requests per hour must be an integer between 1 and 100,000.");
  if (deniedOps.length > 20 || approvalOps.length > 20) errors.push("At most 20 operations per list.");
  if ([...deniedOps, ...approvalOps].some((o) => o.length > 40)) errors.push("Operation names must be 40 characters or fewer.");
  const overlap = deniedOps.filter((o) => approvalOps.includes(o));

  const pendingDiff = useMemo(() => (policy ? diffRules(policy.rules, { ...rules, deniedOperations: deniedOps, approvalOperations: approvalOps }) : []), [policy, rules, denied, approval]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = () => {
    const body = { name: name.trim(), description, status, rules: { ...rules, deniedOperations: deniedOps, approvalOperations: approvalOps }, controlIds, changeNote: changeNote.trim() };
    run<{ id: string; version?: number }>(() => (policy ? api.put(`/policies/${encodeURIComponent(policy.id)}`, body) : api.post("/policies", body)),
      { success: (r) => (policy ? `${policy.id} saved as v${r.version}` : `Policy ${r.id} created (v1)`), onDone: (r) => onSaved(r.id) });
  };

  return (
    <Drawer open onClose={onClose} width="max-w-3xl" title={policy ? `Edit ${policy.name}` : "New policy"} subtitle={policy ? `Saving creates v${policy.version + 1}; v${policy.version} is retained in history.` : "Creates version 1."}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={pending} disabled={errors.length > 0} title={errors.join(" ") || undefined} onClick={save}>{policy ? `Save as v${policy.version + 1}` : "Create policy"}</Button></>}>
      <div className="space-y-5">
        <div className="grid gap-4 md:grid-cols-[1fr_180px]">
          <Field label="Name *">{(id) => <Input id={id} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />}</Field>
          <Field label="Status">{(id) => <Select id={id} value={status} onChange={(e) => setStatus(e.target.value)} options={["active", "draft", "retired"]} />}</Field>
        </div>
        <Field label="Description">{(id) => <Textarea id={id} value={description} maxLength={1000} className="min-h-16 font-sans" onChange={(e) => setDescription(e.target.value)} />}</Field>

        <fieldset className="rounded-md border border-line p-3">
          <legend className="label px-1">Classification decisions</legend>
          <div className="grid gap-3 md:grid-cols-4">
            {CLASSES.map((c) => <Field key={c} label={c}>{(id) => <Select id={id} value={rules.classificationDecisions[c]} onChange={(e) => set("classificationDecisions", { ...rules.classificationDecisions, [c]: e.target.value as Decision })} options={DECISIONS} />}</Field>)}
          </div>
        </fieldset>

        <fieldset className="rounded-md border border-line p-3">
          <legend className="label px-1">Enforcement</legend>
          <ul className="space-y-2.5">
            {FLAGS.map((f) => (
              <li key={f.key} className="flex items-center justify-between gap-3">
                <div><div className="text-sm text-fg">{f.label}</div><div className="text-[11px] text-fg-muted">{f.hint}</div></div>
                <Toggle checked={rules[f.key]} label={f.label} onChange={(v) => set(f.key, v)} />
              </li>
            ))}
          </ul>
          <Field label="When prompt injection is detected" className="mt-3 md:w-64">{(id) => <Select id={id} value={rules.injectionAction} onChange={(e) => set("injectionAction", e.target.value as Decision)} options={DECISIONS} />}</Field>
        </fieldset>

        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Denied operations" hint="Comma-separated, e.g. delete, export_bulk">{(id) => <Input id={id} value={denied} onChange={(e) => setDenied(e.target.value)} />}</Field>
          <Field label="Operations requiring approval" hint="Comma-separated, e.g. write, send_external">{(id) => <Input id={id} value={approval} onChange={(e) => setApproval(e.target.value)} />}</Field>
          <Field label="Max request characters" hint="100 – 100,000">{(id) => <Input id={id} type="number" min={100} max={100000} step={1} value={rules.maxRequestChars} onChange={(e) => set("maxRequestChars", Number(e.target.value))} />}</Field>
          <Field label="Max requests per hour" hint="1 – 100,000">{(id) => <Input id={id} type="number" min={1} max={100000} step={1} value={rules.maxRequestsPerHour} onChange={(e) => set("maxRequestsPerHour", Number(e.target.value))} />}</Field>
        </div>
        {overlap.length > 0 && <Notice tone="warn">{overlap.join(", ")} appear in both lists; check how SENTINEL orders denial and approval for these operations.</Notice>}

        <div>
          <div className="mb-1.5 text-xs font-medium text-fg-dim">Mapped controls ({controlIds.length}/30)</div>
          <Async state={controls}>{(d) => <MultiCheck options={d.items.map((c) => ({ value: c.id, label: `${c.ref} — ${c.title}`, hint: c.framework }))} value={controlIds} onChange={(v) => setControlIds(v.slice(0, 30))} />}</Async>
        </div>

        <Field label="Change note *" hint="Recorded in version history and in the policy-change evidence record.">{(id) => <Textarea id={id} value={changeNote} maxLength={500} className="min-h-16 font-sans" onChange={(e) => setChangeNote(e.target.value)} />}</Field>

        {policy && (
          <div>
            <div className="label mb-1.5">Pending rule changes ({pendingDiff.length})</div>
            {pendingDiff.length ? <ul className="space-y-0.5 font-mono text-[11.5px]">{pendingDiff.map((c) => <li key={c.key}><span className="text-cyan">{c.key}</span>: <span className="text-red-300">{show(c.before)}</span> → <span className="text-emerald-300">{show(c.after)}</span></li>)}</ul> : <p className="text-xs text-fg-muted">No rule changes yet.</p>}
          </div>
        )}
        {errors.length > 0 && <Notice tone="warn"><ul className="list-disc pl-4">{errors.map((e) => <li key={e}>{e}</li>)}</ul></Notice>}
      </div>
    </Drawer>
  );
}

// ---------------- Exceptions ----------------
function Exceptions() {
  const state = useApi<{ items: Exc[] }>("/exceptions");
  const { can, session } = useSession();
  const canRequest = can("exceptions:request"), canDecide = can("exceptions:decide");
  const [requesting, setRequesting] = useState(false);
  const [status, setStatus] = useState("");
  const { pending, run } = useAction();
  const decide = (e: Exc, decision: "approved" | "rejected") => run(() => api.post(`/exceptions/${encodeURIComponent(e.id)}/decide`, { decision }), { success: `Exception ${e.id} ${decision}`, onDone: state.reload });
  const me = session?.user?.name;

  const columns: Column<Exc>[] = [
    { key: "id", header: "ID", render: (e) => <span className="font-mono text-xs text-cyan">{e.id}</span> },
    { key: "policyId", header: "Policy", render: (e) => <Ref type="policy" id={e.policyId} /> },
    { key: "assetId", header: "Asset", render: (e) => <Ref type="asset" id={e.assetId} /> },
    { key: "justification", header: "Justification", render: (e) => <p className="max-w-sm text-xs text-fg-dim">{e.justification}</p> },
    { key: "requestedBy", header: "Requested by" },
    { key: "createdAt", header: "Requested", render: (e) => <span className="whitespace-nowrap text-xs">{fmtDate(e.createdAt)}</span> },
    { key: "expiresAt", header: "Expires", render: (e) => <span className={cx("whitespace-nowrap text-xs", e.expiresAt && new Date(e.expiresAt) < new Date() && "text-amber-300")}>{e.expiresAt ? fmtDate(e.expiresAt) : "No expiry"}{e.expiresAt && new Date(e.expiresAt) < new Date() ? " (expired)" : ""}</span> },
    { key: "status", header: "Status", render: (e) => <Badge>{e.status}</Badge> },
    { key: "approver", header: "Decided by", render: (e) => e.approver || <span className="text-fg-muted">—</span> },
    {
      key: "actions", header: "", render: (e) => {
        if (e.status !== "requested") return null;
        const own = e.requestedBy === me;
        const why = !canDecide ? "Requires exceptions:decide permission" : own ? "Separation of duties: you cannot decide your own request" : undefined;
        return (
          <div className="flex gap-1.5">
            <Button size="sm" variant="secondary" icon={<Check className="size-3.5" />} disabled={!!why || pending} title={why || "Approve exception"} onClick={() => decide(e, "approved")}>Approve</Button>
            <Button size="sm" variant="danger" icon={<X className="size-3.5" />} disabled={!!why || pending} title={why || "Reject exception"} onClick={() => decide(e, "rejected")}>Reject</Button>
          </div>
        );
      },
    },
  ];

  return (
    <>
      <div className="mb-4">
        <Notice tone="warn"><strong>Separation of duties:</strong> the requester of an exception cannot approve or reject it. Exceptions are recorded for governance, with an evidence record for every decision, and <strong>do not bypass runtime enforcement</strong> — SENTINEL continues to apply the bound policy version.</Notice>
      </div>
      <Card title="Policy exceptions" actions={<Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} disabled={!canRequest} title={canRequest ? undefined : "Requires exceptions:request permission"} onClick={() => setRequesting(true)}>Request exception</Button>}>
        <Async state={state}>
          {(d) => <DataTable rows={d.items.filter((e) => !status || e.status === status)} columns={columns} rowKey={(e) => e.id} empty="No exceptions recorded"
            toolbar={<Select aria-label="Filter by status" className="w-40" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="All statuses" options={["requested", "approved", "rejected"]} />} />}
        </Async>
      </Card>
      {requesting && <RequestException onClose={() => setRequesting(false)} onSaved={() => { setRequesting(false); state.reload(); }} />}
    </>
  );
}

function RequestException({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const policies = useApi<{ items: PolicyRow[] }>("/policies");
  const assets = useApi<{ items: { id: string; name: string; type: string }[] }>("/assets");
  const [f, setF] = useState({ policyId: "", assetId: "", justification: "", expires: "" });
  const { pending, run } = useAction();
  const expiresIso = f.expires ? new Date(`${f.expires}T23:59:59`).toISOString() : undefined;
  const pastExpiry = !!f.expires && new Date(`${f.expires}T23:59:59`) < new Date();
  const invalid = !f.policyId || !f.assetId || !f.justification.trim() || pastExpiry;
  const bound = policies.data?.items.find((p) => p.id === f.policyId)?.agents ?? [];
  const save = () => run(() => api.post<{ id: string }>("/exceptions", { policyId: f.policyId, assetId: f.assetId, justification: f.justification.trim(), ...(expiresIso ? { expiresAt: expiresIso } : {}) }), { success: (r) => `Exception ${r.id} requested`, onDone: onSaved });
  return (
    <Modal open onClose={onClose} title="Request policy exception"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={pending} disabled={invalid} onClick={save}>Submit request</Button></>}>
      <div className="space-y-4">
        <Field label="Policy *">{(id) => <Select id={id} value={f.policyId} onChange={(e) => setF({ ...f, policyId: e.target.value })} placeholder={policies.loading ? "Loading…" : "Select a policy…"} options={(policies.data?.items ?? []).map((p) => ({ value: p.id, label: `${p.name} (v${p.version})` }))} />}</Field>
        <Field label="Asset *" hint={bound.length ? `Bound agents: ${bound.map((a) => a.name).join(", ")}` : undefined}>{(id) => <Select id={id} value={f.assetId} onChange={(e) => setF({ ...f, assetId: e.target.value })} placeholder={assets.loading ? "Loading…" : "Select an asset…"} options={(assets.data?.items ?? []).map((a) => ({ value: a.id, label: `${a.name} · ${titleCase(a.type)}` }))} />}</Field>
        <Field label="Justification *">{(id) => <Textarea id={id} value={f.justification} maxLength={1000} className="font-sans" onChange={(e) => setF({ ...f, justification: e.target.value })} />}</Field>
        <Field label="Expires (optional)" hint={pastExpiry ? "Expiry must be in the future." : "Exception expires at the end of this day (local time)."}>{(id) => <Input id={id} type="date" value={f.expires} aria-invalid={pastExpiry} onChange={(e) => setF({ ...f, expires: e.target.value })} />}</Field>
        <p className="text-[11px] text-fg-muted">A different authorized user must decide this request. Approval is a governance record only; it does not change runtime enforcement.</p>
      </div>
    </Modal>
  );
}
