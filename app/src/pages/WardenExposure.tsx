import { useMemo } from "react";
import { Bar, BarChart } from "recharts";
import { Async, Badge, Card, DataTable, Empty, KPI, PageHeader, SimBadge } from "../components/ui";
import { Ref, useInspector } from "../components/Inspector";
import { AXIS, ChartBox, Grid, SERIES, Tooltip, XAxis, YAxis, shortDate, tip } from "../components/charts";
import { useApi } from "../lib/hooks";
import { fmtDateTime } from "../lib/format";

const TYPES = [
  { id: "exposure.public_share", label: "Public shares", tone: "crit" as const },
  { id: "data.movement", label: "Data movement", tone: "warn" as const },
  { id: "exposure.secret_in_prompt", label: "Secrets in prompts", tone: "crit" as const },
  { id: "classification.raised", label: "Classification raised", tone: "info" as const },
];

export default function WardenExposure() {
  const state = useApi<any>("/warden/overview");
  return (
    <div>
      <PageHeader eyebrow="WARDEN" title="Exposure & Movement" description="Sensitive data shared publicly, moved between environments, pasted into prompts, or reclassified upward by WARDEN scans (last 30 days)." />
      <Async state={state}>{(d) => <Body events={d.exposure} />}</Async>
    </div>
  );
}

function Body({ events }: { events: any[] }) {
  const inspect = useInspector();
  const series = useMemo(() => {
    const days: { day: string; count: number }[] = [];
    const now = new Date();
    for (let i = 29; i >= 0; i--) {
      const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i);
      days.push({ day: d.toISOString(), count: events.filter((e) => { const t = new Date(String(e.timestamp).replace(" ", "T")); return t.getFullYear() === d.getFullYear() && t.getMonth() === d.getMonth() && t.getDate() === d.getDate(); }).length });
    }
    return days;
  }, [events]);
  return (
    <>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {TYPES.map((t) => { const n = events.filter((e) => e.eventType === t.id).length; return <KPI key={t.id} label={t.label} value={n} tone={n ? t.tone : "ok"} sub={<span className="font-mono">{t.id}</span>} />; })}
      </div>
      <div className="mt-6">
        <Card title="Exposure events per day" subtitle="All exposure and movement event types, last 30 days" actions={<SimBadge />}>
          {events.length ? (
            <ChartBox label={`Exposure events per day over 30 days, ${events.length} total`} height={200}>
              <BarChart data={series} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <Grid />
                <XAxis dataKey="day" tickFormatter={shortDate} {...AXIS} interval="preserveStartEnd" minTickGap={24} />
                <YAxis allowDecimals={false} {...AXIS} />
                <Tooltip {...tip} labelFormatter={(l) => shortDate(String(l))} />
                <Bar dataKey="count" name="Events" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={18} />
              </BarChart>
            </ChartBox>
          ) : <Empty title="No exposure events in the last 30 days" />}
        </Card>
      </div>
      <div className="mt-6">
        <Card title="Exposure & movement events">
          <DataTable rows={events} rowKey={(e) => e.eventId} onRowClick={(e) => inspect("event", e.eventId)} empty="No exposure events" initialSort={{ key: "timestamp", dir: "desc" }}
            columns={[
              { key: "eventId", header: "Event", render: (e) => <Ref type="event" id={e.eventId} /> },
              { key: "timestamp", header: "Time", render: (e) => <span className="font-mono text-xs">{fmtDateTime(e.timestamp)}</span> },
              { key: "eventType", header: "Type", render: (e) => <span className="font-mono text-xs text-cyan">{e.eventType}</span> },
              { key: "severity", header: "Severity", render: (e) => <Badge>{e.severity}</Badge>, sort: (e) => ["INFORMATIONAL", "LOW", "MEDIUM", "HIGH", "CRITICAL"].indexOf(e.severity) },
              { key: "description", header: "Description", render: (e) => <span className="text-fg-dim">{e.description}</span> },
              { key: "assetId", header: "Asset", render: (e) => (e.assetId ? <Ref type="asset" id={e.assetId} /> : "—") },
              { key: "status", header: "Status", render: (e) => <Badge>{e.status}</Badge> },
              { key: "sim", header: "Data", render: (e) => (e.simulated ? <SimBadge /> : <Badge>LIVE</Badge>) },
            ]} />
        </Card>
      </div>
    </>
  );
}
