import { useMemo, useState } from "react";
import { AlertTriangle, Plus, RefreshCw, ShieldCheck, UserCheck } from "lucide-react";
import { api } from "../lib/api";
import { useAction, useApi } from "../lib/hooks";
import { useSession } from "../lib/session";
import { fmtDateTime, ROLE_LABEL, titleCase, TYPE_LABEL } from "../lib/format";
import { Ref } from "../components/Inspector";
import { Async, Badge, Button, Card, DataTable, Drawer, Empty, Field, Input, KPI, KV, Notice, PageHeader, ScoreBar, Select, Textarea, Timeline, cx, type Column } from "../components/ui";

export const DIMENSIONS = ["identity", "authorization", "data_protection", "model_security", "runtime_controls", "monitoring", "governance", "evidence"] as const;
export const DIM_LABEL: Record<string, string> = { identity: "Identity", authorization: "Authorization", data_protection: "Data protection", model_security: "Model security", runtime_controls: "Runtime controls", monitoring: "Monitoring", governance: "Governance", evidence: "Evidence" };
export const RESIDUAL_TONE: Record<string, "crit" | "high" | "warn" | "ok"> = { CRITICAL: "crit", HIGH: "high", MODERATE: "warn", LOW: "ok" };
export const scoreTone = (n: number) => (n >= 80 ? "ok" : n >= 60 ? "warn" : "crit");

export interface Assessment {
  id: string; name: string; assetId: string; version: number;
  dimensions: Record<string, { score: number; detail: string }>;
  gaps: { dimension: string; score: number; detail: string }[];
  conditions: string[]; requiredApprovals: string[]; readiness: number; residualRisk: string; status: string;
  reviewer: string | null; reviewedAt: string | null; reviewVersion: number | null; evidenceIds: string[];
  createdBy: string; createdAt: string; updatedAt: string; asset?: { id: string; name: string; type: string } | null;
}
export interface AssessmentReview { id: number; assessmentId: string; assessmentVersion: number; decision: string; reviewer: string; reviewerRole: string; rationale: string; conditions: string[]; evidenceId: string | null; createdAt: string }
export interface AssessmentDetail {
  assessment: Assessment; reviews: AssessmentReview[];
  live: { readiness: number; residualRisk: string; openFindings: { id: string; severity: string; title: string }[]; scope: { id: string; name: string; type: string }[]; drift: boolean };
}

export const ResidualBadge = ({ value }: { value: string }) => <Badge tone={RESIDUAL_TONE[value] || "neutral"} title="Residual risk">{value}</Badge>;

export const HUMAN_NOTE = "Final decisions require an authorized human reviewer. The assessor cannot approve their own assessment; reviewer, time, review version and evidence are recorded.";

export default function TrustAssessments() {
  const { can } = useSession();
  const list = useApi<{ items: Assessment[] }>("/assessments");
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const canAssess = can("assurance:assess");

  const columns: Column<Assessment>[] = [
    { key: "id", header: "ID", render: (a) => <span className="font-mono text-xs text-cyan">{a.id}</span> },
    { key: "name", header: "Assessment", render: (a) => <span className="text-fg">{a.name}</span> },
    { key: "asset", header: "Asset", sort: (a) => a.asset?.name || a.assetId, render: (a) => <Ref type="asset" id={a.assetId} label={a.asset?.name || a.assetId} /> },
    { key: "version", header: "Version", sort: (a) => a.version, render: (a) => <span className="font-mono text-xs">v{a.version}</span> },
    { key: "readiness", header: "Readiness", sort: (a) => a.readiness, render: (a) => <ScoreBar value={a.readiness} /> },
    { key: "residualRisk", header: "Residual risk", render: (a) => <ResidualBadge value={a.residualRisk} /> },
    { key: "status", header: "Status", render: (a) => <Badge>{a.status}</Badge> },
    { key: "reviewer", header: "Reviewer", render: (a) => a.reviewer || <span className="text-fg-muted">—</span> },
    { key: "reviewedAt", header: "Reviewed at", sort: (a) => a.reviewedAt || "", render: (a) => <span className="whitespace-nowrap text-xs text-fg-dim">{fmtDateTime(a.reviewedAt)}</span> },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="MISSION ASSURANCE AI"
        title="Trust Assessments"
        description="Deployment trust assessments for AI applications and agents across eight assurance dimensions. Scores are computed from registry, policy, testing, findings and evidence records; final decisions are made by authorized humans."
        actions={<Button variant="primary" icon={<Plus className="size-4" aria-hidden />} disabled={!canAssess} title={canAssess ? undefined : "Your role cannot create assessments (assurance:assess)"} onClick={() => setCreating(true)}>New assessment</Button>}
      />
      <div className="mb-4"><Notice><UserCheck className="mr-1 inline size-3.5" aria-hidden />{HUMAN_NOTE}</Notice></div>
      <Async state={list}>
        {(d) => (
          <>
            <div className="mb-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <KPI label="Assessments" value={d.items.length} />
              <KPI label="Pending review" value={d.items.filter((a) => a.status === "PENDING REVIEW").length} tone="warn" />
              <KPI label="Approved (incl. conditional)" value={d.items.filter((a) => a.status === "APPROVED" || a.status === "CONDITIONALLY APPROVED").length} tone="ok" />
              <KPI label="Critical residual risk" value={d.items.filter((a) => a.residualRisk === "CRITICAL").length} tone="crit" />
            </div>
            <Card title="Assessment register" subtitle="Select a row to review dimensions, gaps, history and record a decision">
              {d.items.length ? <DataTable rows={d.items} columns={columns} rowKey={(a) => a.id} onRowClick={(a) => setOpenId(a.id)} initialSort={{ key: "reviewedAt", dir: "desc" }} /> : <Empty title="No assessments yet">{canAssess && <Button size="sm" onClick={() => setCreating(true)}>Create the first assessment</Button>}</Empty>}
            </Card>
          </>
        )}
      </Async>
      {creating && <NewAssessmentDrawer onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); list.reload(); setOpenId(id); }} />}
      {openId && <AssessmentDrawer id={openId} onClose={() => setOpenId(null)} onChanged={list.reload} />}
    </div>
  );
}

function NewAssessmentDrawer({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const assets = useApi<{ items: { id: string; name: string; type: string; environment: string }[] }>("/assets");
  const [assetId, setAssetId] = useState("");
  const [name, setName] = useState("");
  const { pending, run } = useAction();
  const options = useMemo(() => (assets.data?.items || []).filter((a) => a.type === "application" || a.type === "agent").map((a) => ({ value: a.id, label: `${a.name} · ${TYPE_LABEL[a.type] || a.type} · ${a.environment} (${a.id})` })), [assets.data]);
  const submit = () => run(() => api.post<{ id: string }>("/assessments", { assetId, ...(name.trim() ? { name: name.trim() } : {}) }), { success: (r) => `Assessment ${r.id} created — pending human review`, onDone: (r) => onCreated(r.id) });
  return (
    <Drawer open onClose={onClose} title="New trust assessment" subtitle="Computes readiness for an application or agent from current records" width="max-w-lg"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={pending} disabled={!assetId} onClick={submit}>Create assessment</Button></>}>
      <Async state={assets}>
        {() => (
          <div className="space-y-4">
            <Field label="Application or agent (required)">{(id) => <Select id={id} value={assetId} onChange={(e) => setAssetId(e.target.value)} options={options} placeholder="Select an asset…" />}</Field>
            {!options.length && <Notice tone="warn">No applications or agents are registered.</Notice>}
            <Field label="Assessment name" hint="Optional. Defaults to “<asset> deployment readiness”.">{(id) => <Input id={id} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />}</Field>
            <Notice>The new assessment starts in PENDING REVIEW. You will be recorded as the assessor and cannot make the final decision on it.</Notice>
          </div>
        )}
      </Async>
    </Drawer>
  );
}

/** Assessment detail + human decision drawer. Reused by Readiness, Approvals and Residual Risk pages. */
export function AssessmentDrawer({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged?: () => void }) {
  const state = useApi<AssessmentDetail>(`/assessments/${id}`);
  const { can, session } = useSession();
  const { pending, run } = useAction();
  const changed = () => { state.reload(); onChanged?.(); };
  const canAssess = can("assurance:assess");
  return (
    <Drawer open onClose={onClose} width="max-w-3xl" title={state.data ? state.data.assessment.name : `Assessment ${id}`}
      subtitle={state.data ? <span className="font-mono">{id} · v{state.data.assessment.version} · {state.data.assessment.status}</span> : id}
      footer={state.data && (
        <Button icon={<RefreshCw className="size-4" aria-hidden />} loading={pending} disabled={!canAssess} title={canAssess ? "Recompute scores from current records as a new version (returns to PENDING REVIEW)" : "Your role cannot recompute assessments (assurance:assess)"}
          onClick={() => run(() => api.post<{ version: number; readiness: number }>(`/assessments/${id}/recompute`), { success: (r) => `Recomputed as v${r.version}: readiness ${r.readiness}`, onDone: changed })}>Recompute (new version)</Button>
      )}>
      <Async state={state}>{(d) => <AssessmentBody d={d} userId={session?.user?.id} onChanged={changed} />}</Async>
    </Drawer>
  );
}

function AssessmentBody({ d, userId, onChanged }: { d: AssessmentDetail; userId?: string; onChanged: () => void }) {
  const a = d.assessment;
  const dims = DIMENSIONS.map((k) => ({ key: k, ...(a.dimensions?.[k] || { score: 0, detail: "Not computed" }) }));
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2"><Badge>{a.status}</Badge><ResidualBadge value={a.residualRisk} /><Badge tone="neutral">v{a.version}</Badge></div>
      <div className="grid gap-3 sm:grid-cols-3">
        <KPI label="Readiness (recorded)" value={a.readiness} tone={scoreTone(a.readiness)} sub={`version ${a.version}`} />
        <KPI label="Readiness (live)" value={d.live.readiness} tone={scoreTone(d.live.readiness)} sub={<span>residual {d.live.residualRisk}</span>} />
        <KPI label="Open findings in scope" value={d.live.openFindings.length} tone={d.live.openFindings.length ? "warn" : "ok"} />
      </div>
      {d.live.drift && (
        <Notice tone="warn"><AlertTriangle className="mr-1 inline size-3.5" aria-hidden />Drift detected: live readiness is {d.live.readiness} (residual {d.live.residualRisk}) but this version recorded {a.readiness} (residual {a.residualRisk}). Recompute to create a new version before relying on this decision.</Notice>
      )}
      <KV rows={[["Asset", <Ref type="asset" id={a.assetId} label={a.asset?.name || a.assetId} />], ["Assessor (user ID)", <span className="font-mono text-xs">{a.createdBy}</span>], ["Created", fmtDateTime(a.createdAt)], ["Updated", fmtDateTime(a.updatedAt)], ["Reviewer", a.reviewer || "—"], ["Reviewed at", fmtDateTime(a.reviewedAt)], ["Review version", a.reviewVersion ? `v${a.reviewVersion}` : "—"]]} />

      <section>
        <h3 className="label mb-3">Assurance dimensions</h3>
        <ul className="space-y-2.5">
          {dims.map((x) => (
            <li key={x.key} className="grid grid-cols-[130px_1fr_40px] items-center gap-3">
              <span className="text-sm text-fg">{DIM_LABEL[x.key]}</span>
              <div>
                <div className="h-2 overflow-hidden rounded bg-ink-600" aria-hidden><div className={cx("h-full", { ok: "bg-ok", warn: "bg-warn", crit: "bg-crit" }[scoreTone(x.score)])} style={{ width: `${Math.max(0, Math.min(100, x.score))}%` }} /></div>
                <div className="mt-0.5 text-[11px] text-fg-muted">{x.detail}</div>
              </div>
              <span className="text-right font-mono text-sm tabular-nums text-white" aria-label={`${DIM_LABEL[x.key]} score ${x.score}`}>{x.score}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section>
          <h3 className="label mb-2">Gaps (score &lt; 70)</h3>
          {a.gaps?.length ? <ul className="space-y-1.5">{a.gaps.map((g) => <li key={g.dimension} className="rounded border border-line bg-ink-800/60 px-2.5 py-1.5 text-sm"><span className="font-medium text-white">{DIM_LABEL[g.dimension] || titleCase(g.dimension)}</span> <span className="font-mono text-xs text-red-300">{g.score}</span><div className="text-xs text-fg-muted">{g.detail}</div></li>)}</ul> : <p className="text-sm text-fg-muted">No gaps below threshold.</p>}
        </section>
        <section>
          <h3 className="label mb-2">Conditions</h3>
          {a.conditions?.length ? <ul className="list-disc space-y-1 pl-5 text-sm text-fg">{a.conditions.map((c, i) => <li key={i}>{c}</li>)}</ul> : <p className="text-sm text-fg-muted">No conditions.</p>}
          <h3 className="label mb-2 mt-4">Required approvals</h3>
          <div className="flex flex-wrap gap-1.5">{(a.requiredApprovals || []).map((r) => <Badge key={r} tone="info">{r}</Badge>)}{!a.requiredApprovals?.length && <span className="text-sm text-fg-muted">None listed</span>}</div>
        </section>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section>
          <h3 className="label mb-2">Open findings in scope (live)</h3>
          {d.live.openFindings.length ? <ul className="space-y-1.5">{d.live.openFindings.map((f) => <li key={f.id} className="flex items-start gap-2 text-sm"><Badge>{f.severity}</Badge><Ref type="finding" id={f.id} /><span className="text-fg-dim">{f.title}</span></li>)}</ul> : <p className="text-sm text-fg-muted">No open findings in scope.</p>}
        </section>
        <section>
          <h3 className="label mb-2">Scope assets ({d.live.scope.length})</h3>
          <div className="flex flex-wrap gap-1.5">{d.live.scope.map((s) => <Ref key={s.id} type="asset" id={s.id} label={`${s.name} · ${TYPE_LABEL[s.type] || s.type}`} />)}</div>
          {!!a.evidenceIds?.length && (<><h3 className="label mb-2 mt-4">Decision evidence</h3><div className="flex flex-wrap gap-1.5">{a.evidenceIds.map((e) => <Ref key={e} type="evidence" id={e} />)}</div></>)}
        </section>
      </div>

      <DecisionForm a={a} userId={userId} onChanged={onChanged} />

      <section>
        <h3 className="label mb-3">Review history</h3>
        {d.reviews.length ? (
          <Timeline items={d.reviews.map((r) => ({
            at: r.createdAt,
            tone: r.decision === "APPROVED" ? "ok" : r.decision === "REJECTED" ? "crit" : "warn",
            title: <span className="flex flex-wrap items-center gap-2"><Badge>{r.decision}</Badge><span>{r.reviewer}</span><span className="text-xs text-fg-muted">{ROLE_LABEL[r.reviewerRole] || r.reviewerRole}</span><span className="font-mono text-xs text-fg-muted">v{r.assessmentVersion}</span></span>,
            body: (
              <div className="space-y-1">
                <p className="whitespace-pre-wrap text-fg-dim">{r.rationale}</p>
                {!!r.conditions?.length && <ul className="list-disc pl-4">{r.conditions.map((c, i) => <li key={i}>{c}</li>)}</ul>}
                {r.evidenceId && <div>Evidence: <Ref type="evidence" id={r.evidenceId} /></div>}
              </div>
            ),
          }))} />
        ) : <p className="text-sm text-fg-muted">No decisions recorded yet.</p>}
      </section>
    </div>
  );
}

function DecisionForm({ a, userId, onChanged }: { a: Assessment; userId?: string; onChanged: () => void }) {
  const { can } = useSession();
  const { pending, run } = useAction();
  const [decision, setDecision] = useState("");
  const [rationale, setRationale] = useState("");
  const [conditions, setConditions] = useState((a.conditions || []).join("\n"));
  const canDecide = can("assurance:decide");
  const isAssessor = !!userId && a.createdBy === userId;
  const condList = conditions.split("\n").map((s) => s.trim()).filter(Boolean);
  const pendingReview = a.status === "PENDING REVIEW";
  const invalid = !decision ? "Select a decision" : !rationale.trim() ? "Rationale is required" : decision === "CONDITIONALLY APPROVED" && !condList.length ? "Conditional approval requires at least one condition" : null;
  const submit = () => run(() => api.post(`/assessments/${a.id}/review`, { decision, rationale: rationale.trim(), conditions: decision === "CONDITIONALLY APPROVED" ? condList : decision === "REJECTED" ? [] : condList, version: a.version }), {
    success: `Decision recorded: ${decision} (v${a.version})`, onDone: () => { setDecision(""); setRationale(""); onChanged(); },
  });
  return (
    <section className="rounded-lg border border-brand/40 bg-brand/5 p-4">
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-white"><ShieldCheck className="size-4 text-brand" aria-hidden />Human decision</h3>
      <p className="mb-3 text-xs leading-relaxed text-amber-100">{HUMAN_NOTE}</p>
      {!pendingReview ? (
        <p className="text-sm text-fg-dim">This version is <Badge>{a.status}</Badge>{a.reviewer ? <> by {a.reviewer} on {fmtDateTime(a.reviewedAt)}</> : null}. Recompute to start a new review version.</p>
      ) : !canDecide ? (
        <Notice>Your role cannot record final decisions (requires assurance:decide).</Notice>
      ) : isAssessor ? (
        <Notice tone="warn">Separation of duties: you created this assessment version and cannot make its final decision. Another authorized reviewer must decide.</Notice>
      ) : (
        <div className="space-y-3">
          <Field label="Decision (required)">{(id) => <Select id={id} value={decision} onChange={(e) => setDecision(e.target.value)} placeholder="Select a decision…" options={["APPROVED", "CONDITIONALLY APPROVED", "REJECTED"].map((v) => ({ value: v, label: v }))} />}</Field>
          <Field label="Rationale (required)">{(id) => <Textarea id={id} value={rationale} maxLength={4000} onChange={(e) => setRationale(e.target.value)} placeholder="Explain the basis for this decision, referencing gaps and evidence reviewed." />}</Field>
          <Field label={`Conditions, one per line${decision === "CONDITIONALLY APPROVED" ? " (required)" : ""}`} hint="Pre-filled with computed conditions. Applied to the assessment for conditional approvals.">{(id) => <Textarea id={id} value={conditions} onChange={(e) => setConditions(e.target.value)} />}</Field>
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-fg-muted">{invalid || `Decision applies to version v${a.version}.`}</span>
            <Button variant="primary" loading={pending} disabled={!!invalid} onClick={submit}>Record decision</Button>
          </div>
        </div>
      )}
    </section>
  );
}
