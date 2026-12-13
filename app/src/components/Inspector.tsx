// Global record inspector: any page can open a drill-down drawer for an event, evidence record,
// asset, finding, decision, control or investigation. Keeps cross-module traceability one click away.
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ShieldCheck, ShieldAlert } from "lucide-react";
import { useApi } from "../lib/hooks";
import { fmtDateTime, TYPE_LABEL, titleCase } from "../lib/format";
import { Async, Badge, Drawer, JsonView, KV, SimBadge, Timeline, Code, Notice, cx } from "./ui";

export type RefType = "event" | "evidence" | "asset" | "finding" | "decision" | "control" | "investigation";
type Target = { type: RefType; id: string } | null;
const Ctx = createContext<(type: RefType, id: string) => void>(() => {});
export const useInspector = () => useContext(Ctx);

export function InspectorProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<Target>(null);
  const open = useCallback((type: RefType, id: string) => setTarget({ type, id }), []);
  return (
    <Ctx.Provider value={open}>
      {children}
      {target && <InspectorDrawer key={`${target.type}:${target.id}`} target={target} onClose={() => setTarget(null)} />}
    </Ctx.Provider>
  );
}

/** Clickable reference chip. Non-inspectable types route to their page. */
export function Ref({ type, id, label, className }: { type: string; id: string; label?: ReactNode; className?: string }) {
  const open = useInspector();
  const routes: Record<string, string> = { policy: "/accord/policies", report: "/reports", dashboard: "/dashboard", remediation: "/nova/remediation", assessment: "/assurance/trust" };
  const base = "inline-flex items-center gap-1 rounded border border-line-strong bg-ink-750 px-1.5 py-0.5 font-mono text-[11px] text-cyan hover:border-cyan/60";
  if (routes[type]) return <Link to={type === "investigation" ? `/nova/investigations/${id}` : routes[type]} className={cx(base, className)}>{label || id}</Link>;
  return <button type="button" onClick={(e) => { e.stopPropagation(); open(type as RefType, id); }} className={cx(base, className)}>{label || id}</button>;
}

const PATHS: Record<RefType, (id: string) => string> = {
  event: (id) => `/events/${id}`, evidence: (id) => `/evidence/${id}`, asset: (id) => `/assets/${id}`, finding: (id) => `/findings/${id}`,
  decision: (id) => `/gateway/decisions/${id}`, control: (id) => `/controls/${encodeURIComponent(id)}`, investigation: (id) => `/investigations/${id}`,
};

function InspectorDrawer({ target, onClose }: { target: NonNullable<Target>; onClose: () => void }) {
  const state = useApi<any>(PATHS[target.type](target.id));
  return (
    <Drawer open onClose={onClose} title={`${titleCase(target.type)} ${target.id}`} subtitle="Record inspector — cross-module trace">
      <Async state={state}>{(d) => <Body type={target.type} d={d} />}</Async>
    </Drawer>
  );
}

function Body({ type, d }: { type: RefType; d: any }) {
  switch (type) {
    case "event": {
      const e = d.event;
      return (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2"><Badge>{e.severity}</Badge>{e.decision && <Badge>{e.decision}</Badge>}<Badge>{e.status}</Badge>{e.simulated && <SimBadge />}</div>
          <p className="text-sm text-fg">{e.description}</p>
          <KV rows={[["event_id", <Code>{e.eventId}</Code>], ["timestamp", fmtDateTime(e.timestamp)], ["tenant_id", e.tenantId], ["source_system", e.sourceSystem], ["event_type", e.eventType], ["asset_id", e.assetId ? <Ref type="asset" id={e.assetId} /> : "—"], ["agent_id", e.agentId ? <Ref type="asset" id={e.agentId} /> : "—"], ["user_id", e.userId], ["policy", e.policyId ? `${e.policyId} v${e.policyVersion}` : "—"], ["evidence_reference", e.evidenceReference ? <Ref type="evidence" id={e.evidenceReference} /> : "—"], ["correlation_id", <Code>{e.correlationId}</Code>]]} />
          {d.decision && <div><div className="label mb-2">Policy decision</div><Ref type="decision" id={d.decision.id} label={`${d.decision.id} · ${d.decision.decision}`} /></div>}
          <div><div className="label mb-2">Correlated events ({d.correlated.length})</div>
            <Timeline items={d.correlated.map((c: any) => ({ at: c.timestamp, title: <span><span className="font-mono text-xs text-cyan">{c.sourceSystem}</span> {c.eventType}</span>, body: c.description, tone: c.severity === "CRITICAL" || c.severity === "HIGH" ? "crit" : c.severity === "MEDIUM" ? "warn" : "info" }))} /></div>
          {d.investigations.length > 0 && <div><div className="label mb-2">Investigations</div><div className="flex flex-wrap gap-2">{d.investigations.map((i: any) => <Link key={i.id} className="link text-sm" to={`/nova/investigations/${i.id}`}>{i.id}: {i.title}</Link>)}</div></div>}
        </div>
      );
    }
    case "evidence": {
      const e = d.evidence;
      return (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2"><Badge tone="info">{e.type}</Badge><Badge tone="neutral">{e.sourceSystem}</Badge>{e.simulated && <SimBadge />}</div>
          <h3 className="text-base font-semibold text-white">{e.title}</h3>
          {e.description && <p className="text-sm text-fg-dim">{e.description}</p>}
          <div className={cx("flex items-center gap-2 rounded-md border px-3 py-2 text-xs", d.integrity.intact ? "border-ok/40 bg-ok/5 text-emerald-200" : "border-crit/40 bg-crit/5 text-red-200")}>
            {d.integrity.intact ? <ShieldCheck className="size-4" /> : <ShieldAlert className="size-4" />}
            {d.integrity.intact ? "Integrity verified — SHA-256 of stored content matches." : "Integrity check failed — content hash mismatch."}
          </div>
          <KV rows={[["Evidence ID", <Code>{e.id}</Code>], ["Collected", fmtDateTime(e.collectedAt)], ["Collected by", e.collectedBy], ["Correlation", e.correlationId ? <Code>{e.correlationId}</Code> : "—"], ["SHA-256", <span className="break-all font-mono text-[11px]">{e.sha256}</span>]]} />
          <div><div className="label mb-2">Linked records ({d.links.length})</div><div className="flex flex-wrap gap-1.5">{d.links.map((l: any, i: number) => <Ref key={i} type={l.type} id={l.id} label={`${l.type}: ${l.record?.name || l.record?.title || l.id}`} />)}</div></div>
          <div><div className="label mb-2">Content (redacted, append-only)</div><JsonView value={e.content} /></div>
          <Notice>Evidence supports a control assessment; it does not by itself prove compliance.</Notice>
        </div>
      );
    }
    case "asset": {
      const a = d.asset;
      return (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2"><Badge tone="info">{TYPE_LABEL[a.type] || a.type}</Badge><Badge>{a.classification}</Badge><Badge>{a.risk}</Badge><Badge>{a.status}</Badge>{a.demo && <SimBadge label={a.source === "demo-discovery" ? "DEMO DISCOVERY" : "DEMO"} />}</div>
          <h3 className="text-base font-semibold text-white">{a.name}</h3>
          <KV rows={[["ID", <Code>{a.id}</Code>], ["Provider", a.provider], ["Platform", a.platform], ["Version", a.version], ["Environment", a.environment], ["Owner", a.owner], ["Business unit", a.businessUnit], ["Approved", a.approved ? "Yes" : "No"], ["Policies", (a.policyIds || []).join(", ") || "None"], ["Last assessment", fmtDateTime(a.lastAssessmentAt)]]} />
          {a.type === "agent" && <Link to={`/agents/${a.id}`} className="link text-sm">Open agent security detail →</Link>}
          <div><div className="label mb-2">Relationships ({d.relationships.length})</div><ul className="space-y-1 text-sm">{d.relationships.map((r: any) => <li key={r.id} className="flex items-center gap-2"><span className="font-mono text-[11px] text-fg-muted">{r.direction === "out" ? "→" : "←"} {r.kind}</span>{r.other ? <Ref type="asset" id={r.other.id} label={r.other.name} /> : <span>missing</span>}</li>)}</ul></div>
          <div><div className="label mb-2">Findings ({d.findings.length})</div><div className="flex flex-wrap gap-1.5">{d.findings.map((f: any) => <Ref key={f.id} type="finding" id={f.id} label={`${f.severity} · ${f.title.slice(0, 40)}`} />)}</div></div>
          <div><div className="label mb-2">Recent events</div><ul className="space-y-1 text-xs">{d.events.slice(0, 10).map((e: any) => <li key={e.eventId}><Ref type="event" id={e.eventId} /> <span className="text-fg-dim">{e.description}</span></li>)}</ul></div>
          <div><div className="label mb-2">Evidence ({d.evidence.length})</div><div className="flex flex-wrap gap-1.5">{d.evidence.slice(0, 12).map((e: any) => <Ref key={e.id} type="evidence" id={e.id} />)}</div></div>
        </div>
      );
    }
    case "finding": {
      const f = d.finding;
      return (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2"><Badge>{f.severity}</Badge><Badge>{f.status}</Badge><Badge tone="neutral">{f.category}</Badge><Badge tone="neutral">{f.source}</Badge></div>
          <h3 className="text-base font-semibold text-white">{f.title}</h3>
          <p className="text-sm text-fg-dim">{f.description}</p>
          <KV rows={[["ID", <Code>{f.id}</Code>], ["Asset", d.asset ? <Ref type="asset" id={d.asset.id} label={d.asset.name} /> : "—"], ["Owner", f.owner || "Unassigned"], ["Policy", f.policyId || "—"], ["Detected", fmtDateTime(f.detectedAt)], ["Closed", fmtDateTime(f.closedAt)], ["Remediation", f.remediation], ["Controls", <div className="flex flex-wrap gap-1">{(f.controlIds || []).map((c: string) => <Ref key={c} type="control" id={c} />)}</div>]]} />
          <div><div className="label mb-2">Evidence</div><div className="flex flex-wrap gap-1.5">{d.evidence.length ? d.evidence.map((e: any) => <Ref key={e.id} type="evidence" id={e.id} />) : <span className="text-xs text-fg-muted">None attached</span>}</div></div>
          <div><div className="label mb-2">Activity</div><Timeline items={d.activities.map((a: any) => ({ at: a.createdAt, title: <span><b className="font-medium">{a.actor}</b> · {a.kind}</span>, body: a.body }))} /></div>
          <Link to="/posture" className="link text-sm">Manage in Security Posture →</Link>
        </div>
      );
    }
    case "decision": {
      const x = d.decision;
      return (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2"><Badge>{x.decision}</Badge>{x.classification && <Badge>{x.classification}</Badge>}{x.approvalStatus && <Badge>{x.approvalStatus}</Badge>}<SimBadge /></div>
          <KV rows={[["Decision ID", <Code>{x.id}</Code>], ["Time", fmtDateTime(x.createdAt)], ["Agent", x.agentId ? <Ref type="asset" id={x.agentId} /> : "—"], ["User", x.userId], ["Model", x.modelId ? <Ref type="asset" id={x.modelId} /> : "—"], ["Data source", x.dataSourceId ? <Ref type="asset" id={x.dataSourceId} /> : "—"], ["Operation", x.operation], ["Tool", x.tool || "—"], ["Policy", x.policyId ? `${x.policyId} v${x.policyVersion}` : "None (fail closed)"], ["Executed", x.executed ? "Yes" : "No"], ["Result", x.executionResult], ["Evidence", x.evidenceId ? <Ref type="evidence" id={x.evidenceId} /> : "—"], ["Correlation", <Code>{x.correlationId}</Code>]]} />
          <div><div className="label mb-2">Request (redacted)</div><p className="rounded border border-line bg-ink-950 p-2 font-mono text-xs text-fg-dim">{x.requestRedacted}</p></div>
          <div><div className="label mb-2">Rule evaluations</div><ul className="space-y-1">{(x.reasons || []).map((r: any, i: number) => <li key={i} className="flex items-start gap-2 text-sm"><Badge>{r.decision}</Badge><span className="font-mono text-[11px] text-fg-muted">{r.rule}</span><span className="text-fg-dim">{r.detail}</span></li>)}</ul></div>
          {(x.steps || []).length > 0 && <div><div className="label mb-2">Pipeline</div><ol className="space-y-1 text-sm">{x.steps.map((s: any, i: number) => <li key={i} className="flex gap-2"><Badge>{s.status}</Badge><span className="font-mono text-[11px] text-cyan">{s.module}</span><span className="text-fg-dim">{s.label}: {s.detail}</span></li>)}</ol></div>}
          {x.advisory && <Notice tone="warn"><b>{x.advisory.text}</b> (canOverride: false)</Notice>}
          <div><div className="label mb-2">Correlated events</div><div className="flex flex-wrap gap-1.5">{d.events.map((e: any) => <Ref key={e.eventId} type="event" id={e.eventId} label={`${e.sourceSystem} ${e.eventType}`} />)}</div></div>
        </div>
      );
    }
    case "control": {
      const c = d.control;
      return (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2"><Badge tone="neutral">{c.framework}</Badge><Badge>{c.status}</Badge><Badge>{c.mappingStatus}</Badge>{!c.applicable && <Badge tone="neutral">NOT APPLICABLE</Badge>}</div>
          <h3 className="text-base font-semibold text-white">{c.ref} — {c.title}</h3>
          <p className="text-sm text-fg-dim">{c.description}</p>
          <KV rows={[["Owner", c.owner], ["Last assessed", fmtDateTime(c.lastAssessedAt)], ["Assets", <div className="flex flex-wrap gap-1">{d.assets.map((a: any) => <Ref key={a.id} type="asset" id={a.id} label={a.name} />)}</div>], ["Risks", d.risks.map((r: any) => r.id).join(", ") || "—"]]} />
          <div><div className="label mb-2">Findings ({d.findings.length})</div><div className="flex flex-wrap gap-1.5">{d.findings.map((f: any) => <Ref key={f.id} type="finding" id={f.id} label={`${f.severity} · ${f.status}`} />)}</div></div>
          <div><div className="label mb-2">Evidence ({d.evidence.length})</div><ul className="space-y-1 text-xs">{d.evidence.slice(0, 25).map((e: any) => <li key={e.id}><Ref type="evidence" id={e.id} /> <span className="text-fg-dim">{e.title}</span></li>)}</ul></div>
          <Notice>{d.note}</Notice>
          <Link to="/accord/controls" className="link text-sm">Manage in Controls →</Link>
        </div>
      );
    }
    case "investigation": {
      const i = d.investigation;
      return (
        <div className="space-y-4">
          <div className="flex gap-2"><Badge>{i.severity}</Badge><Badge>{i.status}</Badge><Badge tone="neutral">{i.kind}</Badge></div>
          <h3 className="font-semibold text-white">{i.title}</h3>
          <p className="text-sm text-fg-dim">{i.summary}</p>
          <Link to={`/nova/investigations/${i.id}`} className="link text-sm">Open investigation workspace →</Link>
        </div>
      );
    }
  }
}
