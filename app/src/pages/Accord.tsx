import { Link } from "react-router-dom";
import { BarChart, Bar } from "recharts";
import { ArrowRight, BookCheck, FileStack, Library, ScrollText, ShieldAlert, Scale } from "lucide-react";
import { useApi } from "../lib/hooks";
import { fmtAgo } from "../lib/format";
import { Async, Badge, Card, Empty, KPI, Notice, PageHeader, SimBadge } from "../components/ui";
import { Ref } from "../components/Inspector";
import { AXIS, ChartBox, Legend, SERIES, Tooltip, XAxis, YAxis, legend, tip } from "../components/charts";

type Fw = { key: string; name: string; applicable: boolean; controls: number; implemented: number; evidenced: number; verified: number; proposed: number; notAssessed: number };
type Control = { id: string; framework: string; status: string; mappingStatus: string; applicable: boolean; evidenceCount: number };
type Ev = { id: string; title: string; type: string; sourceSystem: string; collectedAt: string; simulated: boolean };
type Risk = { id: string; status: string };
type Exc = { id: string; status: string };

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

export default function Accord() {
  const fws = useApi<{ items: Fw[] }>("/frameworks");
  const controls = useApi<{ items: Control[] }>("/controls");
  const evidence = useApi<{ items: Ev[]; total: number }>("/evidence");
  const risks = useApi<{ items: Risk[] }>("/risks");
  const exceptions = useApi<{ items: Exc[] }>("/exceptions");

  const cs = controls.data?.items.filter((c) => c.applicable) ?? [];
  const n = cs.length;

  return (
    <div>
      <PageHeader eyebrow="ACCORD" title="ACCORD Governance" description="AI governance, risk and compliance: framework scope, control implementation, evidence traceability, risk register and runtime policy lifecycle." />

      <div className="mb-5">
        <Notice tone="warn">
          <strong className="font-semibold">Evidence supports but does not by itself prove compliance.</strong> Mappings are labeled VERIFIED, PROPOSED or NOT ASSESSED. Framework coverage figures describe this tenant's control records and are not a certification or attestation.
        </Notice>
      </div>

      {controls.error ? <Async state={controls}>{() => null}</Async> : (
        <div className="mb-5 grid gap-4 md:grid-cols-3 xl:grid-cols-6">
          <KPI label="Applicable controls" value={controls.data ? n : "…"} sub={controls.data ? `${controls.data.items.length} in library` : undefined} />
          <KPI label="Implemented" value={controls.data ? `${pct(cs.filter((c) => c.status === "implemented").length, n)}%` : "…"} tone="ok" sub={controls.data ? `${cs.filter((c) => c.status === "implemented").length} of ${n} applicable` : undefined} />
          <KPI label="Evidence-linked" value={controls.data ? `${pct(cs.filter((c) => c.evidenceCount > 0).length, n)}%` : "…"} tone="info" sub={controls.data ? `${cs.filter((c) => c.evidenceCount > 0).length} controls with evidence` : undefined} />
          <div className="card p-4">
            <div className="label">Mapping status</div>
            {controls.data ? (
              <ul className="mt-2 space-y-1.5 text-sm">
                {(["VERIFIED", "PROPOSED", "NOT ASSESSED"] as const).map((m) => (
                  <li key={m} className="flex items-center justify-between gap-2"><Badge>{m}</Badge><span className="font-mono tabular-nums text-white">{cs.filter((c) => c.mappingStatus === m).length}</span></li>
                ))}
              </ul>
            ) : <div className="mt-2 text-sm text-fg-muted">…</div>}
          </div>
          <KPI label="Open risks" value={risks.data ? risks.data.items.filter((r) => r.status !== "closed").length : "…"} tone="warn" sub={risks.data ? `${risks.data.items.length} registered` : undefined} />
          <KPI label="Pending exceptions" value={exceptions.data ? exceptions.data.items.filter((e) => e.status === "requested").length : "…"} tone="crit" sub="Awaiting a decision" />
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Framework coverage" subtitle="Per applicable framework: share of controls implemented and share with at least one linked evidence record (0–100%).">
          <Async state={fws}>
            {(d) => {
              const rows = d.items.filter((f) => f.applicable && f.controls > 0).map((f) => ({ name: f.key, full: f.name, implemented: f.implemented, evidenced: f.evidenced }));
              if (!rows.length) return <Empty title="No applicable frameworks with controls" />;
              return (
                <ChartBox height={Math.max(220, rows.length * 46 + 50)} label={`Framework coverage: ${rows.map((r) => `${r.name} ${r.implemented}% implemented, ${r.evidenced}% evidence-linked`).join("; ")}`}>
                  <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 16, top: 4, bottom: 4 }} barGap={2} barCategoryGap="28%">
                    <XAxis type="number" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v) => `${v}%`} {...AXIS} />
                    <YAxis type="category" dataKey="name" width={110} {...AXIS} />
                    <Tooltip {...tip} formatter={(v: any, name: any) => [`${v}%`, name]} labelFormatter={(l: any, p: any) => p?.[0]?.payload?.full || l} />
                    <Legend {...legend} />
                    <Bar dataKey="implemented" name="Implemented %" fill={SERIES[0]} radius={[0, 4, 4, 0]} barSize={10} />
                    <Bar dataKey="evidenced" name="Evidence-linked %" fill={SERIES[1]} radius={[0, 4, 4, 0]} barSize={10} />
                  </BarChart>
                </ChartBox>
              );
            }}
          </Async>
        </Card>

        <Card title="Recent evidence" subtitle="Append-only, SHA-256 hashed" actions={<Link to="/accord/evidence" className="link text-xs">All evidence</Link>}>
          <Async state={evidence}>
            {(d) => d.items.length ? (
              <ul className="divide-y divide-line">
                {d.items.slice(0, 8).map((e) => (
                  <li key={e.id} className="flex items-start justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm text-fg" title={e.title}>{e.title}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-fg-muted"><span className="font-mono">{e.sourceSystem}</span>·<span>{e.type.replace(/_/g, " ")}</span>·<span>{fmtAgo(e.collectedAt)}</span>{e.simulated && <SimBadge />}</div>
                    </div>
                    <Ref type="evidence" id={e.id} />
                  </li>
                ))}
              </ul>
            ) : <Empty title="No evidence collected yet" />}
          </Async>
        </Card>
      </div>

      <h2 className="mb-3 mt-6 text-sm font-semibold text-white">Governance workspaces</h2>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        {[
          { to: "/accord/frameworks", icon: <Library className="size-5" />, title: "Frameworks", body: "Scope frameworks and review coverage." },
          { to: "/accord/controls", icon: <BookCheck className="size-5" />, title: "Control Library", body: "Implementation and mapping status per control." },
          { to: "/accord/evidence", icon: <FileStack className="size-5" />, title: "Evidence Repository", body: "Append-only, integrity-hashed records." },
          { to: "/accord/risks", icon: <ShieldAlert className="size-5" />, title: "AI Risk Register", body: "Inherent and residual risk, treatments." },
          { to: "/accord/policies", icon: <ScrollText className="size-5" />, title: "Policies & Exceptions", body: "Versioned runtime policies for SENTINEL." },
        ].map((l) => (
          <Link key={l.to} to={l.to} className="card group flex flex-col gap-2 p-4 transition-colors hover:border-cyan/50">
            <div className="flex items-center justify-between text-cyan">{l.icon}<ArrowRight className="size-4 text-fg-muted transition-transform group-hover:translate-x-0.5 group-hover:text-cyan" aria-hidden /></div>
            <div className="text-sm font-semibold text-white">{l.title}</div>
            <p className="text-xs text-fg-dim">{l.body}</p>
          </Link>
        ))}
      </div>
      <p className="mt-4 flex items-center gap-1.5 text-[11px] text-fg-muted"><Scale className="size-3.5" aria-hidden />Framework names are used for mapping reference only; no certification or endorsement is implied.</p>
    </div>
  );
}
