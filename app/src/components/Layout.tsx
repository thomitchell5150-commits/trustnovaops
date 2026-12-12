import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { Activity, BarChart3, Boxes, Building2, ChevronDown, Cog, Database, FlaskConical, Gauge, LogOut, Menu, Radar, Scale, ShieldCheck, Sparkles, X, Plug, Users, ScrollText, FileText, Target, Eye, Search, Bot, Bug, Siren, Lock, Network, FolderSearch, ShieldAlert, KeyRound, Landmark, ListChecks, Library, FileCheck2, BookLock, Workflow, ListTree, Wrench, ClipboardCheck, BadgeCheck, Stamp, TriangleAlert, Rocket } from "lucide-react";
import { useSession } from "../lib/session";
import { ROLE_LABEL } from "../lib/format";
import { Badge, cx } from "./ui";

type Item = { to: string; label: string; icon: any };
export const NAV: { group: string; items: Item[] }[] = [
  { group: "Executive", items: [{ to: "/dashboard", label: "Dashboard", icon: Gauge }, { to: "/risk", label: "Enterprise Risk", icon: Building2 }, { to: "/posture", label: "Security Posture", icon: ShieldCheck }, { to: "/reports", label: "Reports", icon: FileText }] },
  { group: "AI Security", items: [{ to: "/assets", label: "Asset Inventory", icon: Boxes }, { to: "/sentinel", label: "SENTINEL Runtime", icon: Radar }, { to: "/agents", label: "Agent Security", icon: Bot }, { to: "/threats", label: "Threat Detection", icon: Target }, { to: "/testing", label: "Testing", icon: Bug }, { to: "/incidents", label: "Incidents", icon: Siren }] },
  { group: "Data Security", items: [{ to: "/warden", label: "WARDEN", icon: Lock }, { to: "/warden/classification", label: "Classification", icon: ListTree }, { to: "/warden/discovery", label: "Discovery", icon: FolderSearch }, { to: "/warden/exposure", label: "Exposure", icon: ShieldAlert }, { to: "/warden/access-policies", label: "Access Policies", icon: KeyRound }] },
  { group: "Governance", items: [{ to: "/accord", label: "ACCORD", icon: Landmark }, { to: "/accord/risks", label: "Risk Register", icon: TriangleAlert }, { to: "/accord/frameworks", label: "Frameworks", icon: Library }, { to: "/accord/controls", label: "Controls", icon: ListChecks }, { to: "/accord/evidence", label: "Evidence", icon: FileCheck2 }, { to: "/accord/policies", label: "Policies", icon: BookLock }] },
  { group: "Operations", items: [{ to: "/nova", label: "NOVA", icon: Activity }, { to: "/nova/events", label: "Event Explorer", icon: Search }, { to: "/nova/agent-activity", label: "Agent Activity", icon: Workflow }, { to: "/nova/investigations", label: "Investigations", icon: Eye }, { to: "/nova/remediation", label: "Remediation", icon: Wrench }] },
  { group: "Mission Assurance", items: [{ to: "/assurance/trust", label: "Trust Assessments", icon: ClipboardCheck }, { to: "/assurance/readiness", label: "Readiness", icon: Rocket }, { to: "/assurance/approvals", label: "Approvals", icon: Stamp }, { to: "/assurance/residual-risk", label: "Residual Risk", icon: Scale }] },
  { group: "Experience Center", items: [{ to: "/experience", label: "Guided Demos", icon: Sparkles }] },
  { group: "Administration", items: [{ to: "/admin/integrations", label: "Integrations", icon: Plug }, { to: "/admin/users", label: "Users / Roles", icon: Users }, { to: "/admin/settings", label: "Settings", icon: Cog }, { to: "/admin/audit", label: "Audit Logs", icon: ScrollText }] },
];
void BarChart3; void Database; void FlaskConical; void Network; void BadgeCheck;

export function Logo() {
  return (
    <a href="/" className="flex items-center gap-2.5" aria-label="TrustNovaOps home">
      <svg viewBox="0 0 52 52" className="size-7" aria-hidden><polygon points="26,3 45,14 45,38 26,49 7,38 7,14" fill="none" stroke="#e8a020" strokeWidth="2.5" opacity=".7" /><circle cx="26" cy="26" r="5.5" fill="#e8a020" /><circle cx="37" cy="20" r="2.5" fill="#22d3ee" /><circle cx="15" cy="32" r="2.5" fill="#22d3ee" /></svg>
      <span className="leading-none"><span className="block font-display text-xl tracking-[0.12em] text-brand">TRUSTNOVAOPS</span><span className="block font-mono text-[9px] tracking-[0.2em] text-fg-muted">SECURE AI FACTORY™</span></span>
    </a>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const { session, logout } = useSession();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  const isActive = (to: string) => loc.pathname === to || (to !== "/warden" && to !== "/accord" && to !== "/nova" && loc.pathname.startsWith(to + "/"));
  const sidebar = (
    <nav aria-label="Primary" className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-line px-4"><Logo /><button className="lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X className="size-5" /></button></div>
      <div className="flex-1 overflow-y-auto px-2 py-3">
        {NAV.map((g) => (
          <div key={g.group} className="mb-2">
            <button onClick={() => setCollapsed((c) => ({ ...c, [g.group]: !c[g.group] }))} aria-expanded={!collapsed[g.group]} className="label flex w-full items-center justify-between px-2 py-1.5 hover:text-fg-dim">
              {g.group}<ChevronDown className={cx("size-3 transition-transform", collapsed[g.group] && "-rotate-90")} />
            </button>
            {!collapsed[g.group] && g.items.map((it) => (
              <NavLink key={it.to} to={it.to} className={() => cx("flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] transition-colors", isActive(it.to) ? "bg-cyan/10 text-white shadow-[inset_2px_0_0_var(--color-cyan)]" : "text-fg-dim hover:bg-ink-700 hover:text-fg")}>
                <it.icon className={cx("size-4", isActive(it.to) ? "text-cyan" : "text-fg-muted")} aria-hidden />{it.label}
              </NavLink>
            ))}
          </div>
        ))}
      </div>
      <div className="border-t border-line p-3 text-[11px] leading-relaxed text-fg-muted">Synthetic DEMO MODE dataset. Detections and executions are simulated.</div>
    </nav>
  );
  return (
    <div className="flex min-h-full">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-cyan focus:px-3 focus:py-1 focus:text-ink-950">Skip to content</a>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-line bg-ink-900/95 lg:block">{sidebar}</aside>
      {open && <div className="fixed inset-0 z-40 lg:hidden"><div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} /><aside className="absolute inset-y-0 left-0 w-72 border-r border-line bg-ink-900">{sidebar}</aside></div>}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-ink-900/90 px-4 backdrop-blur md:px-6">
          <button className="lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu className="size-5" /></button>
          <div className="hidden min-w-0 sm:block">
            <div className="truncate text-sm font-medium text-white">{session?.tenant?.name}</div>
            <div className="font-mono text-[10px] text-fg-muted">tenant_id: {session?.tenant?.id}</div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Badge tone="brand">DEMO MODE</Badge>
            {session?.mode === "demo" ? <Badge tone="warn" title="Demo persona sign-in. This is not production authentication."><span className="md:hidden">DEMO AUTH</span><span className="hidden md:inline">DEMO AUTH · NOT PRODUCTION SECURITY</span></Badge> : <Badge tone="ok">OIDC SESSION</Badge>}
            <div className="hidden text-right sm:block">
              <div className="text-xs text-fg">{session?.user?.name}</div>
              <div className="font-mono text-[10px] text-cyan">{ROLE_LABEL[session?.user?.role || ""]}</div>
            </div>
            <button onClick={logout} className="rounded-md border border-line-strong p-2 text-fg-muted hover:border-cyan/50 hover:text-white" aria-label="Sign out" title="Sign out / switch persona"><LogOut className="size-4" /></button>
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-[1500px] flex-1 px-4 py-6 md:px-6">{children}</main>
      </div>
    </div>
  );
}

export function Toaster() {
  const [items, setItems] = useState<{ id: number; message: string; kind: string }[]>([]);
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent).detail;
      const id = Date.now() + Math.random();
      setItems((x) => [...x, { id, ...d }]);
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 5000);
    };
    window.addEventListener("tno:toast", h);
    return () => window.removeEventListener("tno:toast", h);
  }, []);
  return (
    <div aria-live="polite" className="fixed bottom-4 right-4 z-[60] flex w-80 flex-col gap-2">
      {items.map((t) => <div key={t.id} role="status" className={cx("rounded-md border px-3 py-2 text-sm shadow-lg", t.kind === "error" ? "border-crit/50 bg-[#2a1214] text-red-100" : t.kind === "ok" ? "border-ok/50 bg-[#0d2119] text-emerald-100" : "border-line-strong bg-ink-750 text-fg")}>{t.message}</div>)}
    </div>
  );
}
