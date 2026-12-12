import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Lock, Save, TriangleAlert } from "lucide-react";
import { api } from "../lib/api";
import { useAction, useApi } from "../lib/hooks";
import { useSession } from "../lib/session";
import { fmtDateTime, titleCase } from "../lib/format";
import { FRAMEWORKS } from "../../../shared/catalog";
import { DEFAULT_TRUST_WEIGHTS, TRUST_DIMENSIONS, type TrustWeights } from "../../../shared/rbac";
import { Async, Badge, Button, Card, Field, Input, KV, Notice, PageHeader, Toggle, cx } from "../components/ui";

const DIM_LABEL: Record<string, string> = { identity: "Identity", privileges: "Privileges", dataAccess: "Data access", runtime: "Runtime behavior", auditability: "Auditability" };
const CONTROLS: [string, string][] = [
  ["Server-side RBAC", "Every API route re-checks the caller's role against the permission matrix; the UI only hides controls."],
  ["Tenant isolation", "Every query is scoped by the session's tenant id; cross-tenant references return 404."],
  ["CSRF protection", "State-changing requests require the X-TNO-Request header and a same-origin HttpOnly session cookie."],
  ["Rate limits", "Per-user/IP limits on authentication, gateway evaluation, demos and other sensitive routes."],
  ["Append-only records", "Database triggers reject UPDATE/DELETE on evidence and audit logs; events may only change triage status. Evidence content is SHA-256 hashed."],
  ["Prompt redaction", "Requests are scanned and secrets / personal data redacted before storage."],
  ["Fail closed", "A gateway request with no applicable policy is denied; a missing or unknown role is granted no permissions."],
];

export default function Settings() {
  const state = useApi<any>("/settings");
  return (
    <div>
      <PageHeader eyebrow="ADMINISTRATION" title="Settings" description="Tenant configuration for trust scoring and testing, plus a read-only summary of the platform's security controls." />
      <Async state={state}>{(s) => <Body s={s} onSaved={(n) => state.setData(n)} />}</Async>
    </div>
  );
}

function Body({ s, onSaved }: { s: any; onSaved: (n: any) => void }) {
  const { can, session } = useSession();
  const canWrite = can("settings:write");
  const canReal = can("tests:real_target");
  const act = useAction();
  const [w, setW] = useState<TrustWeights>({ ...DEFAULT_TRUST_WEIGHTS, ...(s.trustWeights || {}) });
  useEffect(() => setW({ ...DEFAULT_TRUST_WEIGHTS, ...(s.trustWeights || {}) }), [s.trustWeights]);
  const sum = TRUST_DIMENSIONS.reduce((a, d) => a + (Number(w[d]) || 0), 0);
  const valid = sum === 100 && TRUST_DIMENSIONS.every((d) => Number.isInteger(w[d]) && w[d] >= 0 && w[d] <= 100);
  const dirty = TRUST_DIMENSIONS.some((d) => w[d] !== (s.trustWeights?.[d] ?? DEFAULT_TRUST_WEIGHTS[d]));

  const save = () => act.run(() => api.put("/settings", { trustWeights: w }), { success: "Trust weights saved", onDone: onSaved });
  const setReal = (v: boolean) => {
    if (v && !window.confirm("Enable real-target testing? Administrators will be able to request adversarial tests against real, authorized AI endpoints through connected connectors.")) return;
    act.run(() => api.put("/settings", { realTargetTestingEnabled: v }), { success: `Real-target testing ${v ? "enabled" : "disabled"}`, onDone: onSaved });
  };
  const scope = (s.frameworkScope || {}) as Record<string, boolean>;

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card title="Agent trust score weights" subtitle="Weighted average across five dimensions. Mandatory control failures override the score to 0 regardless of weights." actions={!canWrite ? <Badge tone="neutral"><Lock className="size-3" aria-hidden />READ ONLY</Badge> : undefined}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (valid && canWrite) save(); }}>
          <div className="grid gap-3 sm:grid-cols-5">
            {TRUST_DIMENSIONS.map((d) => (
              <Field key={d} label={DIM_LABEL[d] || titleCase(d)}>{(id) => <Input id={id} type="number" min={0} max={100} step={1} inputMode="numeric" value={Number.isNaN(w[d]) ? "" : w[d]} disabled={!canWrite} onChange={(e) => setW({ ...w, [d]: e.target.value === "" ? 0 : Math.round(Number(e.target.value)) })} />}</Field>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div role="status" aria-live="polite" className={cx("rounded border px-2.5 py-1 font-mono text-xs", sum === 100 ? "border-ok/40 bg-ok/10 text-emerald-300" : "border-crit/40 bg-crit/10 text-red-300")}>
              Sum: {sum} / 100 {sum === 100 ? "· valid" : `· ${sum > 100 ? "reduce" : "add"} ${Math.abs(100 - sum)}`}
            </div>
            <div className="flex h-2 min-w-40 flex-1 overflow-hidden rounded bg-ink-600" aria-hidden>
              {TRUST_DIMENSIONS.map((d, i) => <div key={d} className={["bg-cyan", "bg-blue", "bg-brand", "bg-ok", "bg-high"][i]} style={{ width: `${Math.min(100, (w[d] / Math.max(sum, 100)) * 100)}%` }} />)}
            </div>
          </div>
          <div className="flex gap-2">
            <Button type="submit" variant="primary" icon={<Save className="size-4" aria-hidden />} loading={act.pending} disabled={!canWrite || !valid || !dirty} title={!canWrite ? "Requires settings:write (administrator or security administrator)" : !valid ? "Weights must be whole numbers summing to 100" : undefined}>Save weights</Button>
            <Button type="button" variant="ghost" disabled={!canWrite} onClick={() => setW({ ...DEFAULT_TRUST_WEIGHTS })}>Reset to equal (20 each)</Button>
          </div>
          <p className="text-[11px] text-fg-muted">Last updated {fmtDateTime(s.updatedAt)}{s.updatedBy ? ` by ${s.updatedBy}` : ""}. Changes apply to every agent trust score immediately and are audited.</p>
        </form>
      </Card>

      <Card title="Real-target testing" subtitle="Allow security tests to run against configured external AI endpoints" actions={<Toggle label="Real-target testing" checked={!!s.realTargetTestingEnabled} disabled={!canReal || act.pending} onChange={setReal} />}>
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm">Status: <Badge tone={s.realTargetTestingEnabled ? "warn" : "neutral"}>{s.realTargetTestingEnabled ? "ENABLED" : "DISABLED"}</Badge></div>
          <Notice tone="warn"><span className="flex gap-2"><TriangleAlert className="size-4 shrink-0" aria-hidden /><span>When enabled, administrators may request security tests (prompt injection, data exfiltration and jailbreak probes) against real targets instead of the built-in simulator. Each request still requires an explicit written authorization reference, is audited, and only executes through a configured and CONNECTED connector for the target platform — otherwise it is refused and no traffic is sent. Only enable for systems you own or are explicitly authorized to test.</span></span></Notice>
          {!canReal && <p className="text-xs text-fg-muted">Only administrators (permission <code>tests:real_target</code>) can change this setting.</p>}
        </div>
      </Card>

      <Card title="Environment" subtitle="Read-only">
        <KV rows={[
          ["Demo mode", s.demoMode ? <Badge tone="brand">ON · SYNTHETIC DATA</Badge> : <Badge tone="neutral">OFF</Badge>],
          ["Authentication", session?.mode === "oidc" ? <Badge tone="blue">OIDC / SSO</Badge> : <span className="flex flex-wrap items-center gap-2"><Badge tone="brand">DEMO SIGN-IN</Badge><span className="text-xs text-fg-muted">Not production authentication</span></span>],
          ["Session", "Server-side signed HttpOnly cookie; no tokens in browser storage"],
          ["Tenant", session?.tenant ? `${session.tenant.name} (${session.tenant.id})` : "—"],
          ["Signed in as", session?.user ? `${session.user.name} · ${session.user.role.replace(/_/g, " ")}` : "—"],
        ]} />
      </Card>

      <Card title="Framework scope" actions={<Link to="/accord/frameworks" className="link text-xs">Manage in ACCORD →</Link>}>
        <ul className="space-y-1.5 text-sm">
          {FRAMEWORKS.map((f) => {
            const on = scope[f.key] ?? f.defaultApplicable;
            return <li key={f.key} className="flex items-center gap-2"><Badge tone={on ? "ok" : "neutral"}>{on ? "IN SCOPE" : "OUT OF SCOPE"}</Badge><span className="text-fg-dim">{f.name}</span></li>;
          })}
        </ul>
      </Card>

      <Card title="Security controls" subtitle="Platform safeguards (informational, not configurable here)" className="xl:col-span-2">
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {CONTROLS.map(([t, d]) => <li key={t} className="rounded-md border border-line bg-ink-850 p-3"><div className="text-sm font-medium text-white">{t}</div><p className="mt-0.5 text-xs text-fg-dim">{d}</p></li>)}
        </ul>
      </Card>
    </div>
  );
}
