import { Link } from "react-router-dom";
import { Check, Minus, AlertTriangle } from "lucide-react";
import { Async, Badge, Card, DataTable, Notice, PageHeader, Spinner, ErrorState } from "../components/ui";
import { Ref } from "../components/Inspector";
import { useApi } from "../lib/hooks";

const CLASSES = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"] as const;
const FLAGS = [
  { k: "requireVerifiedIdentity", label: "Verified identity" },
  { k: "requireApprovedModel", label: "Approved model" },
  { k: "enforceToolAllowlist", label: "Tool allowlist" },
  { k: "enforceDataAuthorization", label: "Data authorization" },
];
const Flag = ({ on, label }: { on: boolean; label: string }) => (
  <span className={`inline-flex items-center gap-1 text-xs ${on ? "text-emerald-300" : "text-fg-muted"}`} title={`${label}: ${on ? "enforced" : "not enforced"}`}>
    {on ? <Check className="size-3.5" aria-hidden /> : <Minus className="size-3.5" aria-hidden />}{label}<span className="sr-only">{on ? " enforced" : " not enforced"}</span>
  </span>
);

export default function AccessPolicies() {
  const policies = useApi<any>("/policies");
  const agents = useApi<any>("/agents");
  const assets = useApi<any>("/assets");
  return (
    <div>
      <PageHeader eyebrow="WARDEN · ACCESS POLICIES" title="Access Policies" description="How each ACCORD runtime policy maps WARDEN classifications to SENTINEL decisions, and what each agent can actually reach as a result."
        actions={<Link to="/accord/policies" className="link text-sm">Edit policies in ACCORD →</Link>} />
      <Card title="Policy × classification matrix" subtitle="Decision SENTINEL applies for data of each classification, plus enforcement flags">
        <Async state={policies}>{(d) => (
          <DataTable rows={d.items} rowKey={(p: any) => p.id} searchable={false} empty="No policies defined"
            columns={[
              { key: "id", header: "Policy", render: (p: any) => <div><Ref type="policy" id={p.id} label={`${p.id} v${p.version}`} /><div className="mt-1 text-fg">{p.name}</div></div>, search: (p: any) => `${p.id} ${p.name}` },
              { key: "status", header: "Status", render: (p: any) => <Badge>{p.status}</Badge> },
              ...CLASSES.map((c) => ({ key: c, header: c, render: (p: any) => <Badge>{p.rules?.classificationDecisions?.[c] || "DENY"}</Badge>, sort: (p: any) => p.rules?.classificationDecisions?.[c] || "" })),
              { key: "flags", header: "Enforcement", render: (p: any) => <div className="flex flex-col gap-0.5">{FLAGS.map((f) => <Flag key={f.k} on={!!p.rules?.[f.k]} label={f.label} />)}</div> },
              { key: "ops", header: "Operations", render: (p: any) => <div className="space-y-1 text-xs"><div><span className="text-fg-muted">Injection:</span> <Badge>{p.rules?.injectionAction || "DENY"}</Badge></div><div><span className="text-fg-muted">Denied:</span> {(p.rules?.deniedOperations || []).join(", ") || "—"}</div><div><span className="text-fg-muted">Approval:</span> {(p.rules?.approvalOperations || []).join(", ") || "—"}</div></div> },
              { key: "agents", header: "Agents", render: (p: any) => p.agents?.length ? <div className="flex flex-wrap gap-1">{p.agents.map((g: any) => <Ref key={g.id} type="asset" id={g.id} label={g.name} />)}</div> : <span className="text-fg-muted">none</span>, sort: (p: any) => p.agents?.length || 0 },
            ]} />
        )}</Async>
      </Card>
      <div className="mt-6">
        <Card title="Agent × authorized data" subtitle="Each agent's authorized data sources and the decision its bound policy yields for that source's classification">
          {policies.error || agents.error || assets.error ? <ErrorState error={(policies.error || agents.error || assets.error)!} onRetry={() => { policies.reload(); agents.reload(); assets.reload(); }} />
            : !policies.data || !agents.data || !assets.data ? <Spinner />
            : <AgentMatrix policies={policies.data.items} agents={agents.data.items} assets={assets.data.items} />}
        </Card>
      </div>
    </div>
  );
}

function AgentMatrix({ policies, agents, assets }: { policies: any[]; agents: any[]; assets: any[] }) {
  const byPolicy = new Map(policies.map((p) => [p.id, p]));
  const byAsset = new Map(assets.map((a) => [a.id, a]));
  const rows = agents.flatMap((g) => {
    const ids: string[] = Array.isArray(g.authorizedData) ? g.authorizedData : [];
    const p = g.policyId ? byPolicy.get(g.policyId) : null;
    const active = p && p.status === "active";
    return (ids.length ? ids : [null]).map((dsId) => {
      const ds = dsId ? byAsset.get(dsId) : null;
      const cls: string | null = ds?.classification || null;
      const decision = !dsId ? null : !active ? "DENY" : cls ? p.rules?.classificationDecisions?.[cls] || "DENY" : "DENY";
      const note = !dsId ? "No authorized data" : !g.policyId ? "No policy — fail closed DENY" : !p ? "Policy not found — fail closed DENY" : !active ? `Policy ${p.status} — fail closed DENY` : !ds ? "Source not in registry — DENY" : `${p.id} maps ${cls} → ${decision}`;
      return { key: `${g.id}:${dsId || "none"}`, agent: g, ds, dsId, cls, decision, note, policy: p };
    });
  });
  const restrictedCount = rows.filter((r) => r.cls === "RESTRICTED").length;
  const restrictedAllowed = rows.filter((r) => r.cls === "RESTRICTED" && r.decision !== "DENY").length;
  return (
    <div className="space-y-3">
      {restrictedCount > 0 && <Notice tone={restrictedAllowed ? "crit" : "warn"}>{restrictedCount} agent grant(s) include RESTRICTED data{restrictedAllowed ? `; ${restrictedAllowed} are not denied by policy (allowed or approval-gated)` : "; all are denied by the bound policy"}.</Notice>}
      <DataTable rows={rows} rowKey={(r) => r.key} initialSort={{ key: "agent", dir: "asc" }}
        columns={[
          { key: "agent", header: "Agent", render: (r) => <div><Ref type="asset" id={r.agent.id} /><div className="mt-1 text-fg">{r.agent.name}</div></div>, sort: (r) => r.agent.id, search: (r) => `${r.agent.id} ${r.agent.name}` },
          { key: "policy", header: "Policy", render: (r) => (r.agent.policyId ? <Ref type="policy" id={r.agent.policyId} /> : <Badge tone="crit">NONE</Badge>), sort: (r) => r.agent.policyId || "" },
          { key: "ds", header: "Data source", render: (r) => (r.dsId ? <div><Ref type="asset" id={r.dsId} /><div className="mt-1 text-xs text-fg-dim">{r.ds?.name || "Unknown"}</div></div> : <span className="text-fg-muted">—</span>), sort: (r) => r.dsId || "", search: (r) => `${r.dsId || ""} ${r.ds?.name || ""}` },
          { key: "cls", header: "Classification", render: (r) => (r.cls ? <span className="inline-flex items-center gap-1"><Badge>{r.cls}</Badge>{r.cls === "RESTRICTED" && <AlertTriangle className="size-3.5 text-crit" aria-label="RESTRICTED access" />}</span> : "—"), sort: (r) => (r.cls ? CLASSES.indexOf(r.cls as any) : -1) },
          { key: "decision", header: "Resulting decision", render: (r) => (r.decision ? <Badge>{r.decision}</Badge> : "—"), sort: (r) => r.decision || "" },
          { key: "note", header: "Basis", render: (r) => <span className="text-xs text-fg-dim">{r.note}</span> },
        ]} />
      <p className="text-xs text-fg-muted">Resulting decision is the classification rule only. SENTINEL also applies identity, model, tool, operation and injection checks at runtime and returns the most restrictive outcome.</p>
    </div>
  );
}
