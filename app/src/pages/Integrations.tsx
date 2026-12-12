import { useState } from "react";
import { CheckCircle2, CircleDashed, KeyRound, PlugZap, ShieldCheck } from "lucide-react";
import { api } from "../lib/api";
import { useAction, useApi } from "../lib/hooks";
import { useSession } from "../lib/session";
import { fmtDateTime } from "../lib/format";
import { Async, Badge, Button, Card, Empty, KV, Notice, PageHeader, cx } from "../components/ui";

export default function Integrations() {
  const state = useApi<{ items: any[] }>("/connectors");
  const counts = (s: string) => (state.data?.items || []).filter((c) => c.status === s).length;
  return (
    <div>
      <PageHeader eyebrow="ADMINISTRATION" title="Integrations" description="Connectors to AI platforms, identity providers, SIEM and ITSM systems. Status reflects what has actually been verified — nothing is reported as connected without a successful live check." />
      <div className="mb-6 grid gap-3 md:grid-cols-2">
        <Notice><span className="flex gap-2"><ShieldCheck className="size-4 shrink-0" aria-hidden /><span><b>CONNECTED</b> is shown only after a successful real authentication and health check against the provider. <b>CONFIGURED</b> means the required environment variables are present but no successful check has been recorded (or no health check is implemented). <b>DEMO</b> means synthetic inventory is shown because nothing is configured.</span></span></Notice>
        <Notice><span className="flex gap-2"><KeyRound className="size-4 shrink-0" aria-hidden /><span>Credentials live only in <b>server environment variables</b>. They are never stored in the database, never sent to the browser and never displayed — this page shows only variable names and whether each is set.</span></span></Notice>
      </div>
      {state.data && (
        <div className="mb-4 flex flex-wrap gap-2 text-xs text-fg-dim">
          {["CONNECTED", "CONFIGURED", "ERROR", "DEMO", "NOT CONFIGURED"].map((s) => <span key={s} className="flex items-center gap-1.5"><Badge>{s}</Badge>{counts(s)}</span>)}
        </div>
      )}
      <Async state={state}>
        {(d) => d.items.length ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{d.items.map((c) => <ConnectorCard key={c.id} c={c} onTested={state.reload} />)}</div>
        ) : <Empty title="No connectors in the catalog" />}
      </Async>
    </div>
  );
}

function ConnectorCard({ c, onTested }: { c: any; onTested: () => void }) {
  const { can } = useSession();
  const canManage = can("connectors:manage");
  const { pending, run } = useAction();
  const [res, setRes] = useState<{ status: string; detail: string } | null>(null);
  const configured = c.env.every((e: any) => e.set);
  const test = () => run(() => api.post<{ status: string; detail: string }>(`/connectors/${c.id}/test`), { success: (r) => `${c.name}: ${r.status}`, onDone: (r) => { setRes(r); onTested(); } });
  const title = !canManage ? "Requires connectors:manage (administrator)" : !configured ? "Set the required environment variables on the server first" : undefined;
  return (
    <Card title={<span className="flex items-center gap-2">{c.name}</span>} subtitle={c.provider} actions={<Badge>{c.status}</Badge>} className="flex flex-col" bodyClass="flex flex-1 flex-col gap-4">
      <KV rows={[["Auth method", c.auth], ["Last check", fmtDateTime(c.lastCheckAt)], ["Last sync", fmtDateTime(c.lastSyncAt)], ...(c.lastError ? [["Last error", <span className="text-red-300">{c.lastError}</span>] as [string, any]] : [])]} />
      <div>
        <div className="label mb-1.5">Capabilities</div>
        <ul className="space-y-1 text-xs">
          {c.capabilities.map((x: string) => {
            const impl = x.startsWith("Implemented:");
            return <li key={x} className="flex items-start gap-2"><Badge tone={impl ? "ok" : "neutral"}>{impl ? "IMPLEMENTED" : "INTENDED"}</Badge><span className="text-fg-dim">{x.replace(/^(Implemented|Intended):\s*/, "")}</span></li>;
          })}
        </ul>
      </div>
      <div>
        <div className="label mb-1.5">Required environment variables</div>
        <ul className="space-y-1">
          {c.env.map((e: any) => (
            <li key={e.name} className="flex items-center gap-2 font-mono text-[11px]">
              {e.set ? <CheckCircle2 className="size-3.5 text-ok" aria-hidden /> : <CircleDashed className="size-3.5 text-fg-muted" aria-hidden />}
              <span className="text-fg">{e.name}</span>
              <span className={cx("ml-auto", e.set ? "text-emerald-300" : "text-fg-muted")}>{e.set ? "set" : "not set"}</span>
            </li>
          ))}
        </ul>
      </div>
      {c.demoNote && <Notice tone="warn">{c.demoNote}</Notice>}
      {res && <Notice tone={res.status === "CONNECTED" ? "info" : res.status === "ERROR" ? "crit" : "warn"}><b>{res.status}</b> — {res.detail}</Notice>}
      <div className="mt-auto">
        <Button size="sm" icon={<PlugZap className="size-4" aria-hidden />} loading={pending} disabled={!canManage || !configured} title={title} onClick={test}>Test connection</Button>
        {!canManage && <p className="mt-1.5 text-[11px] text-fg-muted">Only administrators can test connectors.</p>}
      </div>
    </Card>
  );
}
