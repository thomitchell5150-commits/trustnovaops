import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { KeyRound, ShieldCheck, TriangleAlert } from "lucide-react";
import { api } from "../lib/api";
import { useApi } from "../lib/hooks";
import { useSession } from "../lib/session";
import { Logo } from "../components/Layout";
import { Button, Notice, Select, Spinner, ErrorState, cx } from "../components/ui";

export default function Login() {
  const meta = useApi<any>("/meta");
  const { refresh } = useSession();
  const [params] = useSearchParams();
  const [tenantId, setTenant] = useState("tno-demo");
  const [persona, setPersona] = useState("USR-ADMIN");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(params.get("error"));
  const login = async () => {
    setBusy(true); setErr(null);
    try { await api.post("/auth/demo-login", { tenantId, personaId: persona }); await refresh(); }
    catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  };
  return (
    <div className="flex min-h-full items-center justify-center px-4 py-10">
      <div className="w-full max-w-xl">
        <div className="mb-8 flex justify-center"><Logo /></div>
        <div className="card p-6 md:p-8">
          <h1 className="font-display text-4xl tracking-wide text-white">Secure AI Factory™</h1>
          <p className="mt-1 text-sm text-fg-dim">AI security, governance and assurance for regulated enterprises — NOVA · SENTINEL AI · WARDEN · ACCORD · MISSION ASSURANCE AI.</p>
          {meta.error && <div className="mt-6"><ErrorState error={meta.error} onRetry={meta.reload} /></div>}
          {!meta.data && !meta.error && <Spinner />}
          {meta.data && (
            <div className="mt-6 space-y-5">
              {meta.data.oidc.configured && (
                <div>
                  <a href="/api/v1/auth/oidc/login" className="flex w-full items-center justify-center gap-2 rounded-md bg-cyan px-4 py-2.5 text-sm font-semibold text-ink-950 hover:bg-cyan/90"><ShieldCheck className="size-4" />Sign in with SSO ({meta.data.oidc.issuer})</a>
                  <p className="mt-2 text-center text-[11px] text-fg-muted">OpenID Connect · authorization code + PKCE · server-side session</p>
                </div>
              )}
              {meta.data.demoAuth && (
                <div className="space-y-4">
                  <div className="flex items-start gap-2 rounded-md border border-warn/40 bg-warn/5 p-3 text-xs text-amber-100">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
                    <span><b>Demo sign-in.</b> Pick a synthetic persona to explore role-based access. This is <b>not production authentication</b>{meta.data.oidc.configured ? "" : " — OIDC is not configured for this deployment"}. All data is synthetic.</span>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-fg-dim" htmlFor="tenant">Demo tenant</label>
                    <Select id="tenant" value={tenantId} onChange={(e) => setTenant(e.target.value)} options={meta.data.tenants.map((t: any) => ({ value: t.id, label: t.name }))} />
                  </div>
                  <fieldset>
                    <legend className="mb-1.5 text-xs font-medium text-fg-dim">Persona &amp; role</legend>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {meta.data.personas.map((p: any) => (
                        <label key={p.id} className={cx("flex cursor-pointer flex-col rounded-md border px-3 py-2 transition-colors", persona === p.id ? "border-cyan bg-cyan/10" : "border-line-strong hover:border-cyan/40")}>
                          <input type="radio" name="persona" value={p.id} checked={persona === p.id} onChange={() => setPersona(p.id)} className="sr-only" />
                          <span className="text-sm text-white">{p.name}</span>
                          <span className="font-mono text-[10.5px] text-cyan">{p.roleLabel}</span>
                          <span className="text-[11px] text-fg-muted">{p.title}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <Button variant="primary" className="w-full" loading={busy} onClick={login} icon={<KeyRound className="size-4" />}>Enter demo workspace</Button>
                </div>
              )}
              {!meta.data.demoAuth && !meta.data.oidc.configured && <Notice tone="crit">No sign-in method is configured. Access is denied (fail closed).</Notice>}
              {err && <Notice tone="crit">{err}</Notice>}
              <p className="text-[11px] leading-relaxed text-fg-muted">Sessions use an HttpOnly, SameSite cookie. No access tokens are stored in browser storage. Every API call is authorized server-side against your role and tenant.</p>
            </div>
          )}
        </div>
        <p className="mt-4 text-center text-xs text-fg-muted"><a href="/" className="link">← Back to trustnovaops.com</a></p>
      </div>
    </div>
  );
}
