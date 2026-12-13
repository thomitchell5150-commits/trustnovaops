import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BarChart, Bar } from "recharts";
import { useApi } from "../lib/hooks";
import { qs } from "../lib/api";
import { fmtDateTime } from "../lib/format";
import { Ref, useInspector } from "../components/Inspector";
import { Async, Badge, Card, DataTable, Empty, Field, KPI, PageHeader, Select, SimBadge, type Column } from "../components/ui";
import { AXIS, ChartBox, Grid, Legend, Tooltip, XAxis, YAxis, legend, tip } from "../components/charts";

const DECISIONS = ["ALLOW", "REQUIRE_APPROVAL", "DENY"] as const;
const DECISION_COLOR: Record<string, string> = { ALLOW: "#0aac23", REQUIRE_APPROVAL: "#fbb315", DENY: "#dc3c3d" };
const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "0%");

export default function AgentActivity() {
  const [agent, setAgent] = useState("");
  const agents = useApi<{ items: any[] }>("/agents");
  const state = useApi<{ items: any[] }>(`/gateway/decisions${qs({ limit: 500, agent })}`);
  const inspect = useInspector();
  const names = useMemo(() => new Map((agents.data?.items || []).map((a) => [a.id, a.name as string])), [agents.data]);

  const stats = useMemo(() => {
    const items = state.data?.items || [];
    const c = Object.fromEntries(DECISIONS.map((d) => [d, items.filter((x) => x.decision === d).length])) as Record<string, number>;
    const by = new Map<string, Record<string, any>>();
    for (const x of items) {
      const k = x.agentId || "(no agent)";
      const row = by.get(k) || { agent: k, label: names.get(k) || k, ALLOW: 0, REQUIRE_APPROVAL: 0, DENY: 0, total: 0 };
      if (x.decision in row) row[x.decision]++;
      row.total++;
      by.set(k, row);
    }
    return { total: items.length, c, byAgent: [...by.values()].sort((a, b) => b.total - a.total).slice(0, 15) };
  }, [state.data, names]);

  const columns: Column<any>[] = [
    { key: "createdAt", header: "Time", className: "whitespace-nowrap font-mono text-[11px] text-fg-dim", render: (x) => fmtDateTime(x.createdAt) },
    { key: "agentId", header: "Agent", render: (x) => x.agentId ? <Ref type="asset" id={x.agentId} label={names.get(x.agentId) || x.agentId} /> : <span className="text-fg-muted">—</span>, search: (x) => `${x.agentId} ${names.get(x.agentId) || ""}` },
    { key: "operation", header: "Operation", className: "font-mono text-[11px]" },
    { key: "tool", header: "Tool", render: (x) => x.tool ? <Ref type="asset" id={x.tool} /> : <span className="text-fg-muted">—</span> },
    { key: "dataSourceId", header: "Data source", render: (x) => x.dataSourceId ? <Ref type="asset" id={x.dataSourceId} /> : <span className="text-fg-muted">—</span> },
    { key: "classification", header: "Class.", render: (x) => x.classification ? <Badge>{x.classification}</Badge> : <span className="text-fg-muted">—</span> },
    { key: "decision", header: "Decision", render: (x) => <Badge>{x.decision}</Badge> },
    { key: "policyId", header: "Policy", className: "whitespace-nowrap font-mono text-[11px] text-fg-dim", render: (x) => x.policyId ? `${x.policyId} v${x.policyVersion}` : "none · fail closed" },
    { key: "executed", header: "Executed", render: (x) => <Badge tone={x.executed ? "ok" : "neutral"}>{x.executed ? "YES" : "NO"}</Badge>, sort: (x) => (x.executed ? 1 : 0) },
    { key: "approvalStatus", header: "Approval", render: (x) => x.approvalStatus ? <Badge>{x.approvalStatus}</Badge> : <span className="text-fg-muted">—</span> },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="NOVA"
        title="Agent Activity"
        description="Every agent request evaluated by the SENTINEL gateway: deterministic policy decision, data classification and whether the (simulated) action executed."
        actions={<div className="w-64"><Field label="Agent filter">{(id) => <Select id={id} value={agent} placeholder="All agents" onChange={(e) => setAgent(e.target.value)} options={(agents.data?.items || []).map((a) => ({ value: a.id, label: `${a.name} (${a.id})` }))} />}</Field></div>}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KPI label="Decisions" value={state.data ? stats.total : "…"} sub={agent ? `Agent ${names.get(agent) || agent}` : "Latest 500, all agents"} />
        <KPI label="Allowed" tone="ok" value={state.data ? stats.c.ALLOW : "…"} sub={`${pct(stats.c.ALLOW, stats.total)} of decisions`} />
        <KPI label="Require approval" tone="warn" value={state.data ? stats.c.REQUIRE_APPROVAL : "…"} sub={<>{pct(stats.c.REQUIRE_APPROVAL, stats.total)} · <Link className="link" to="/assurance/approvals">approval queue</Link></>} />
        <KPI label="Denied" tone="crit" value={state.data ? stats.c.DENY : "…"} sub={`${pct(stats.c.DENY, stats.total)} of decisions`} />
      </div>

      <Card className="mb-4" title="Decisions by agent" subtitle="Top 15 agents by volume · stacked ALLOW / REQUIRE APPROVAL / DENY" actions={<SimBadge />}>
        <Async state={state}>
          {() => stats.byAgent.length ? (
            <ChartBox height={Math.max(220, stats.byAgent.length * 28 + 60)} label="Horizontal stacked bar chart of gateway decisions per agent: allowed, requiring approval and denied">
              <BarChart data={stats.byAgent} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                <Grid />
                <XAxis type="number" {...AXIS} allowDecimals={false} />
                <YAxis type="category" dataKey="label" {...AXIS} width={190} tickFormatter={(v: string) => (v.length > 28 ? `${v.slice(0, 27)}…` : v)} />
                <Tooltip {...tip} />
                <Legend {...legend} formatter={(v) => String(v).replace(/_/g, " ")} />
                {DECISIONS.map((d, i) => <Bar key={d} dataKey={d} stackId="a" fill={DECISION_COLOR[d]} maxBarSize={16} radius={i === DECISIONS.length - 1 ? [0, 4, 4, 0] : [0, 0, 0, 0]} />)}
              </BarChart>
            </ChartBox>
          ) : <Empty title="No gateway decisions yet" />}
        </Async>
      </Card>

      <Card title="Gateway decisions" bodyClass="p-3">
        <Async state={state}>
          {(d) => <DataTable rows={d.items} columns={columns} rowKey={(x) => x.id} onRowClick={(x) => inspect("decision", x.id)} pageSize={20} initialSort={{ key: "createdAt", dir: "desc" }} empty="No decisions recorded" />}
        </Async>
      </Card>
    </div>
  );
}
