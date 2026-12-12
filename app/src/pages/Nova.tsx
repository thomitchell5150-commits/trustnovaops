import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Activity, AlertOctagon, FolderSearch, Pause, Play, RefreshCw, ShieldAlert, UserCheck } from "lucide-react";
import { BarChart, Bar } from "recharts";
import { useApi } from "../lib/hooks";
import { fmtAgo, fmtDateTime } from "../lib/format";
import { Ref } from "../components/Inspector";
import { Async, Badge, Button, Card, Empty, KPI, PageHeader, SimBadge, cx } from "../components/ui";
import { AXIS, ChartBox, Grid, Legend, SERIES, Tooltip, XAxis, YAxis, legend, shortDate, tip } from "../components/charts";

// Fixed source → palette slot mapping (never cycled).
export const SOURCES = ["SENTINEL", "WARDEN", "ACCORD", "ASSET_REGISTRY", "TESTING", "MISSION_ASSURANCE", "NOVA", "POSTURE"] as const;
const SOURCE_COLOR: Record<string, string> = Object.fromEntries(SOURCES.map((s, i) => [s, SERIES[i]]));

export function SourceChip({ source }: { source: string }) {
  const c = SOURCE_COLOR[source] || "#5d6a85";
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded border border-line-strong bg-ink-850 px-1.5 py-0.5 font-mono text-[10.5px] text-fg">
      <span className="size-2 rounded-full" style={{ background: c }} aria-hidden />{source.replace(/_/g, " ")}
    </span>
  );
}

const ts = (s: string) => new Date(String(s).replace(" ", "T")).getTime();

export default function Nova() {
  const nav = useNavigate();
  const events = useApi<{ items: any[]; total: number }>("/events?days=7&limit=500");
  const invs = useApi<{ items: any[] }>("/investigations");
  const pending = useApi<{ items: any[] }>("/gateway/decisions?approval=pending");
  const findings = useApi<{ items: any[]; total: number }>("/findings?status=active");
  const [paused, setPaused] = useState(false);
  const [lastRefresh, setLastRefresh] = useState(() => new Date());

  const { reload: reloadEvents } = events;
  useEffect(() => {
    if (paused) return;
    const h = window.setInterval(() => { reloadEvents(); setLastRefresh(new Date()); }, 20_000);
    return () => window.clearInterval(h);
  }, [paused, reloadEvents]);

  const kpi = useMemo(() => {
    const day = Date.now() - 86400_000;
    const ev = events.data?.items || [];
    const recent = ev.filter((e) => ts(e.timestamp) >= day);
    return {
      e24: recent.length,
      hc24: recent.filter((e) => e.severity === "HIGH" || e.severity === "CRITICAL").length,
      openInv: (invs.data?.items || []).filter((i) => i.status !== "closed").length,
      pending: pending.data?.items.length ?? 0,
      findings: findings.data?.total ?? findings.data?.items.length ?? 0,
    };
  }, [events.data, invs.data, pending.data, findings.data]);

  const byDay = useMemo(() => {
    const ev = events.data?.items || [];
    const days: Record<string, any>[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400_000);
      days.push({ day: d.toISOString().slice(0, 10), ...Object.fromEntries(SOURCES.map((s) => [s, 0])) });
    }
    const idx = new Map(days.map((d, i) => [d.day, i]));
    for (const e of ev) {
      const k = new Date(ts(e.timestamp)).toISOString().slice(0, 10);
      const i = idx.get(k);
      if (i !== undefined && e.sourceSystem in days[i]) days[i][e.sourceSystem]++;
    }
    return days;
  }, [events.data]);
  const activeSources = SOURCES.filter((s) => byDay.some((d) => d[s] > 0));

  const loading = (x: { data: unknown }) => (x.data ? undefined : "…");

  return (
    <div>
      <PageHeader
        eyebrow="NOVA"
        title="NOVA Security Operations Command Center"
        description="Normalized, correlated security events from every Secure AI Factory module — SENTINEL, WARDEN, ACCORD, the asset registry, testing and mission assurance — with investigations and response in one place."
        actions={<>
          <Link to="/nova/events" className="link text-sm">Event Explorer →</Link>
          <Button size="sm" variant="ghost" icon={<RefreshCw className="size-4" aria-hidden />} onClick={() => { events.reload(); invs.reload(); pending.reload(); findings.reload(); setLastRefresh(new Date()); }}>Refresh</Button>
        </>}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <KPI label="Events · 24h" value={loading(events) ?? kpi.e24} sub="All sources" icon={<Activity className="size-4" />} onClick={() => nav("/nova/events?days=1")} />
        <KPI label="High + critical · 24h" value={loading(events) ?? kpi.hc24} tone={kpi.hc24 ? "crit" : "ok"} sub="Severity HIGH or CRITICAL" icon={<AlertOctagon className="size-4" />} onClick={() => nav("/nova/events?days=1&severity=HIGH")} />
        <KPI label="Open investigations" value={loading(invs) ?? kpi.openInv} tone={kpi.openInv ? "warn" : "ok"} sub="Open or in progress" icon={<FolderSearch className="size-4" />} onClick={() => nav("/nova/investigations")} />
        <KPI label="Pending approvals" value={loading(pending) ?? kpi.pending} tone={kpi.pending ? "warn" : "ok"} sub="Gateway REQUIRE_APPROVAL" icon={<UserCheck className="size-4" />} onClick={() => nav("/assurance/approvals")} />
        <KPI label="Open findings" value={loading(findings) ?? kpi.findings} tone={kpi.findings ? "warn" : "ok"} sub="Not closed" icon={<ShieldAlert className="size-4" />} onClick={() => nav("/posture")} />
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Card
          className="xl:col-span-3"
          title={<span className="flex items-center gap-2">Live event feed {!paused && <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-ok"><span className="size-1.5 animate-pulse rounded-full bg-ok motion-reduce:animate-none" aria-hidden />LIVE</span>}{paused && <Badge tone="neutral">PAUSED</Badge>}</span>}
          subtitle={`Auto-refresh every 20s · last refresh ${lastRefresh.toLocaleTimeString()}`}
          actions={<Button size="sm" variant="ghost" aria-pressed={paused} icon={paused ? <Play className="size-4" aria-hidden /> : <Pause className="size-4" aria-hidden />} onClick={() => setPaused((p) => !p)}>{paused ? "Resume" : "Pause"}</Button>}
          bodyClass="p-0"
        >
          <Async state={events}>
            {(d) => d.items.length ? (
              <ul className="max-h-[460px] divide-y divide-line overflow-y-auto" aria-live={paused ? "off" : "polite"} aria-relevant="additions">
                {d.items.slice(0, 40).map((e) => (
                  <li key={e.eventId} className="flex flex-col gap-1 px-4 py-2.5 hover:bg-ink-750/40 md:flex-row md:items-start md:gap-3">
                    <div className="flex shrink-0 items-center gap-2 md:w-56">
                      <span className="w-14 font-mono text-[11px] text-fg-muted" title={fmtDateTime(e.timestamp)}>{fmtAgo(e.timestamp)}</span>
                      <SourceChip source={e.sourceSystem} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge>{e.severity}</Badge>
                        {e.decision && <Badge>{e.decision}</Badge>}
                        <span className="font-mono text-[11px] text-cyan">{e.eventType}</span>
                        {e.simulated && <SimBadge />}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-fg-dim" title={e.description}>{e.description}</p>
                    </div>
                    <Ref type="event" id={e.eventId} className="shrink-0 self-start" />
                  </li>
                ))}
              </ul>
            ) : <Empty title="No events in the last 7 days" />}
          </Async>
        </Card>

        <Card className="xl:col-span-2" title="Events by source · 7 days" subtitle="Stacked daily count per source system">
          <Async state={events}>
            {() => activeSources.length ? (
              <ChartBox height={320} label={`Stacked bar chart of events per day over the last 7 days by source: ${activeSources.join(", ")}`}>
                <BarChart data={byDay} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <Grid />
                  <XAxis dataKey="day" {...AXIS} tickFormatter={shortDate} />
                  <YAxis {...AXIS} allowDecimals={false} />
                  <Tooltip {...tip} labelFormatter={(l) => shortDate(String(l))} />
                  <Legend {...legend} formatter={(v) => String(v).replace(/_/g, " ")} />
                  {activeSources.map((s, i) => <Bar key={s} dataKey={s} stackId="a" fill={SOURCE_COLOR[s]} maxBarSize={28} radius={i === activeSources.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]} />)}
                </BarChart>
              </ChartBox>
            ) : <Empty title="No events to chart" />}
          </Async>
        </Card>

        <Card className="xl:col-span-3" title="Open investigations" actions={<Link to="/nova/investigations" className="link text-xs">All investigations →</Link>} bodyClass="p-0">
          <Async state={invs}>
            {(d) => {
              const open = d.items.filter((i) => i.status !== "closed").slice(0, 8);
              return open.length ? (
                <ul className="divide-y divide-line">
                  {open.map((i) => (
                    <li key={i.id}>
                      <Link to={`/nova/investigations/${i.id}`} className="flex flex-wrap items-center gap-2 px-4 py-2.5 hover:bg-ink-750/40">
                        <span className="font-mono text-[11px] text-cyan">{i.id}</span>
                        <Badge>{i.severity}</Badge><Badge>{i.status}</Badge>
                        {i.kind === "incident" && <Badge tone="brand">INCIDENT</Badge>}
                        <span className="min-w-0 flex-1 truncate text-sm text-fg">{i.title}</span>
                        <span className="font-mono text-[11px] text-fg-muted">{i.linkCounts?.event ?? 0} events · {fmtAgo(i.updatedAt)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <Empty title="No open investigations" />;
            }}
          </Async>
        </Card>

        <Card className="xl:col-span-2" title="Recent policy violations" subtitle="SENTINEL policy.denied events" actions={<Link to="/nova/events?type=policy.denied" className="link text-xs">Explore →</Link>} bodyClass="p-0">
          <Async state={events}>
            {(d) => {
              const v = d.items.filter((e) => e.eventType === "policy.denied").slice(0, 8);
              return v.length ? (
                <ul className="divide-y divide-line">
                  {v.map((e) => (
                    <li key={e.eventId} className="px-4 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge>{e.severity}</Badge>
                        {e.agentId && <Ref type="asset" id={e.agentId} />}
                        {e.policyId && <span className="font-mono text-[11px] text-fg-muted">{e.policyId} v{e.policyVersion}</span>}
                        <span className="ml-auto font-mono text-[11px] text-fg-muted">{fmtAgo(e.timestamp)}</span>
                      </div>
                      <div className="mt-1 flex items-start gap-2">
                        <p className={cx("min-w-0 flex-1 text-xs text-fg-dim")}>{e.description}</p>
                        <Ref type="event" id={e.eventId} />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : <Empty title="No policy violations in the last 7 days" />;
            }}
          </Async>
        </Card>
      </div>
    </div>
  );
}
