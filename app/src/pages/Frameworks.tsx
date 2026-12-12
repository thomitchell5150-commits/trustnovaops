import { useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { api } from "../lib/api";
import { useAction, useApi } from "../lib/hooks";
import { useSession } from "../lib/session";
import { Async, Badge, Empty, Notice, PageHeader, Toggle, cx } from "../components/ui";

type Fw = { key: string; name: string; defaultApplicable: boolean; applicable: boolean; controls: number; implemented: number; evidenced: number; verified: number; proposed: number; notAssessed: number };
const CONFIGURABLE = new Set(["CMMC", "FEDRAMP"]);

function Meter({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs"><span className="text-fg-dim">{label}</span><span className="font-mono tabular-nums text-white">{value}%</span></div>
      <div className="h-1.5 overflow-hidden rounded bg-ink-600" role="meter" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
        <div className={cx("h-full", color)} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

export default function Frameworks() {
  const state = useApi<{ items: Fw[] }>("/frameworks");
  const { can } = useSession();
  const canWrite = can("governance:write");
  const nav = useNavigate();
  const { pending, run } = useAction();

  const setApplicable = (f: Fw, v: boolean) => run(() => api.put(`/frameworks/${encodeURIComponent(f.key)}`, { applicable: v }), { success: `${f.name} marked ${v ? "applicable" : "not applicable"}`, onDone: state.reload });

  return (
    <div>
      <PageHeader eyebrow="ACCORD" title="Frameworks" description="Choose which frameworks are in scope for this tenant and review control coverage. Toggling scope updates applicability for every control in that framework." />
      <div className="mb-5">
        <Notice tone="warn">Coverage reflects internal control records and linked evidence. Evidence supports but does not by itself prove compliance, and nothing here constitutes a certification, authorization or third-party attestation. CMMC and FedRAMP mappings are configurable and off by default.</Notice>
      </div>
      <Async state={state}>
        {(d) => d.items.length ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {d.items.map((f) => (
              <article key={f.key} className={cx("card flex flex-col p-4", !f.applicable && "opacity-80")}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] text-cyan">{f.key}</div>
                    <h2 className="mt-0.5 text-sm font-semibold text-white">{f.name}</h2>
                  </div>
                  <Toggle checked={f.applicable} label={`${f.name} applicable`} disabled={!canWrite || pending} onChange={(v) => setApplicable(f, v)} />
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Badge tone={f.applicable ? "ok" : "neutral"}>{f.applicable ? "In scope" : "Out of scope"}</Badge>
                  {CONFIGURABLE.has(f.key) && <Badge tone="brand" title="Optional framework, disabled by default">Configurable</Badge>}
                </div>
                {!canWrite && <p className="mt-1 text-[11px] text-fg-muted" title="Requires governance:write permission">Scope changes require governance:write.</p>}
                <div className="mt-4 space-y-3">
                  <div className="flex items-baseline justify-between"><span className="label">Controls</span><span className="font-display text-3xl leading-none text-white">{f.controls}</span></div>
                  <Meter label="Implemented" value={f.implemented} color="bg-ok" />
                  <Meter label="Evidence-linked" value={f.evidenced} color="bg-cyan" />
                </div>
                <ul className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 text-center">
                  {([["VERIFIED", f.verified], ["PROPOSED", f.proposed], ["NOT ASSESSED", f.notAssessed]] as const).map(([k, v]) => (
                    <li key={k} className="flex flex-col items-center gap-1"><span className="font-mono text-lg tabular-nums text-white">{v}</span><Badge>{k}</Badge></li>
                  ))}
                </ul>
                <button type="button" onClick={() => nav(`/accord/controls?framework=${encodeURIComponent(f.key)}`)} className="link mt-4 inline-flex items-center gap-1 self-start text-sm">
                  View controls <ArrowRight className="size-3.5" aria-hidden />
                </button>
              </article>
            ))}
          </div>
        ) : <Empty title="No frameworks configured" />}
      </Async>
    </div>
  );
}
