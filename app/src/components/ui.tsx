import { useEffect, useId, useMemo, useRef, useState, type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, ChevronsUpDown, Inbox, Loader2, Search, X, FlaskConical } from "lucide-react";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

// ---------- Buttons ----------
type BtnVariant = "primary" | "secondary" | "ghost" | "danger";
export function Button({ variant = "secondary", size = "md", loading, icon, children, className, disabled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: "sm" | "md"; loading?: boolean; icon?: ReactNode }) {
  const styles: Record<BtnVariant, string> = {
    primary: "bg-cyan text-ink-950 hover:bg-cyan/90 border-cyan font-semibold",
    secondary: "bg-ink-700 text-fg border-line-strong hover:border-cyan/60 hover:text-white",
    ghost: "bg-transparent text-fg-dim border-transparent hover:text-fg hover:bg-ink-700",
    danger: "bg-crit/15 text-crit border-crit/40 hover:bg-crit/25",
  };
  return (
    <button {...rest} disabled={disabled || loading} className={cx("inline-flex items-center justify-center gap-2 rounded-md border transition-colors disabled:cursor-not-allowed disabled:opacity-50", size === "sm" ? "px-2.5 py-1 text-xs" : "px-3.5 py-2 text-sm", styles[variant], className)}>
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
}

// ---------- Badges ----------
const TONE: Record<string, string> = {
  crit: "bg-crit/15 text-red-300 border-crit/40", high: "bg-high/15 text-orange-300 border-high/40", warn: "bg-warn/15 text-amber-300 border-warn/40",
  ok: "bg-ok/15 text-emerald-300 border-ok/40", info: "bg-cyan/10 text-cyan border-cyan/30", blue: "bg-blue/15 text-blue-300 border-blue/40",
  neutral: "bg-ink-600/60 text-fg-dim border-line-strong", brand: "bg-brand/15 text-brand border-brand/40",
};
const AUTO: Record<string, string> = {
  CRITICAL: "crit", HIGH: "high", MEDIUM: "warn", LOW: "blue", INFORMATIONAL: "neutral",
  DENY: "crit", ALLOW: "ok", REQUIRE_APPROVAL: "warn",
  RESTRICTED: "crit", CONFIDENTIAL: "high", INTERNAL: "blue", PUBLIC: "ok",
  APPROVED: "ok", "CONDITIONALLY APPROVED": "warn", REJECTED: "crit", "PENDING REVIEW": "info",
  VERIFIED: "ok", PROPOSED: "warn", "NOT ASSESSED": "neutral",
  CONNECTED: "ok", CONFIGURED: "blue", ERROR: "crit", DEMO: "brand", "NOT CONFIGURED": "neutral",
  open: "warn", in_progress: "info", closed: "neutral", new: "info", triaged: "blue", in_investigation: "warn", active: "ok", inactive: "neutral", disabled: "neutral",
  pending: "warn", approved: "ok", rejected: "crit", requested: "warn", done: "ok", wont_fix: "neutral", monitoring: "blue",
  implemented: "ok", partially_implemented: "warn", not_implemented: "crit", not_assessed: "neutral",
  pass: "ok", fail: "crit", PASS: "ok", FAIL: "crit", TRUSTED: "ok", CONDITIONAL: "warn", UNTRUSTED: "crit",
  LOW_RISK: "ok", MODERATE: "warn",
};
export function Badge({ children, tone, className, title }: { children: ReactNode; tone?: keyof typeof TONE; className?: string; title?: string }) {
  const key = typeof children === "string" ? children : "";
  const t = tone || (AUTO[key] as keyof typeof TONE) || (key.startsWith("UNTRUSTED") ? "crit" : "neutral");
  return <span title={title} className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 font-mono text-[10.5px] font-medium uppercase tracking-wide", TONE[t], className)}>{typeof children === "string" ? children.replace(/_/g, " ") : children}</span>;
}
export const SimBadge = ({ label = "SIMULATED" }: { label?: string }) => <Badge tone="brand" title="Synthetic data or simulated output"><FlaskConical className="size-3" aria-hidden />{label}</Badge>;

// ---------- Layout primitives ----------
export function PageHeader({ title, eyebrow, description, actions, demo = true }: { title: string; eyebrow?: string; description?: ReactNode; actions?: ReactNode; demo?: boolean }) {
  return (
    <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
      <div>
        {eyebrow && <div className="label mb-1 text-cyan/80">{eyebrow}</div>}
        <h1 className="flex flex-wrap items-center gap-3 font-display text-4xl tracking-wide text-white">{title}{demo && <SimBadge label="DEMO DATA" />}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm text-fg-dim">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
export function Card({ title, subtitle, actions, children, className, bodyClass }: { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cx("card", className)}>
      {(title || actions) && (
        <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
          <div>
            {title && <h2 className="text-sm font-semibold text-white">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-fg-muted">{subtitle}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cx("p-4", bodyClass)}>{children}</div>
    </section>
  );
}
export function KPI({ label, value, sub, tone = "info", icon, onClick }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "info" | "ok" | "warn" | "crit" | "neutral"; icon?: ReactNode; onClick?: () => void }) {
  const bar: Record<string, string> = { info: "bg-cyan", ok: "bg-ok", warn: "bg-warn", crit: "bg-crit", neutral: "bg-fg-muted" };
  const Comp: any = onClick ? "button" : "div";
  return (
    <Comp onClick={onClick} className={cx("card relative overflow-hidden p-4 text-left", onClick && "transition-colors hover:border-cyan/50")}>
      <span className={cx("absolute inset-y-0 left-0 w-0.5", bar[tone])} aria-hidden />
      <div className="flex items-start justify-between gap-2">
        <div className="label">{label}</div>
        {icon && <div className="text-fg-muted">{icon}</div>}
      </div>
      <div className="mt-2 font-display text-4xl leading-none tracking-wide text-white">{value}</div>
      {sub && <div className="mt-1.5 text-xs text-fg-muted">{sub}</div>}
    </Comp>
  );
}
export function Tabs({ tabs, value, onChange }: { tabs: { id: string; label: ReactNode }[]; value: string; onChange: (id: string) => void }) {
  return (
    <div role="tablist" className="mb-4 flex flex-wrap gap-1 border-b border-line">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)} className={cx("-mb-px border-b-2 px-3 py-2 text-sm transition-colors", value === t.id ? "border-cyan text-white" : "border-transparent text-fg-muted hover:text-fg")}>{t.label}</button>
      ))}
    </div>
  );
}

// ---------- States ----------
export const Spinner = ({ label = "Loading…" }: { label?: string }) => (
  <div role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-fg-muted"><Loader2 className="size-4 animate-spin" aria-hidden />{label}</div>
);
export const ErrorState = ({ error, onRetry }: { error: Error | string; onRetry?: () => void }) => (
  <div role="alert" className="flex flex-col items-center gap-3 rounded-lg border border-crit/30 bg-crit/5 px-4 py-8 text-center">
    <AlertTriangle className="size-6 text-crit" aria-hidden />
    <p className="text-sm text-red-200">{typeof error === "string" ? error : error.message}</p>
    {onRetry && <Button size="sm" onClick={onRetry}>Retry</Button>}
  </div>
);
export const Empty = ({ title = "Nothing here yet", children }: { title?: string; children?: ReactNode }) => (
  <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-fg-muted"><Inbox className="size-6" aria-hidden /><div className="text-fg-dim">{title}</div>{children}</div>
);
/** Renders loading / error / content for a useApi result. */
export function Async<T>({ state, children }: { state: { data: T | null; error: Error | null; loading: boolean; reload: () => void }; children: (d: T) => ReactNode }) {
  if (state.error) return <ErrorState error={state.error} onRetry={state.reload} />;
  if (!state.data) return <Spinner />;
  return <>{children(state.data)}</>;
}

// ---------- Form fields ----------
export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: (id: string) => ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-xs font-medium text-fg-dim">{label}</label>
      {children(id)}
      {hint && <p className="text-[11px] text-fg-muted">{hint}</p>}
    </div>
  );
}
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx("input", p.className)} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cx("input min-h-24 font-mono text-[13px]", p.className)} />;
export function Select({ options, placeholder, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { options: (string | { value: string; label: string })[]; placeholder?: string }) {
  return (
    <select {...p} className={cx("input pr-8", p.className)}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => (typeof o === "string" ? <option key={o} value={o}>{o.replace(/_/g, " ")}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
    </select>
  );
}
export function MultiCheck({ options, value, onChange, disabled }: { options: { value: string; label: string; hint?: string }[]; value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  return (
    <div className="flex max-h-48 flex-col gap-1 overflow-auto rounded-md border border-line-strong bg-ink-850 p-2">
      {options.map((o) => (
        <label key={o.value} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-ink-700">
          <input type="checkbox" disabled={disabled} className="accent-cyan" checked={value.includes(o.value)} onChange={(e) => onChange(e.target.checked ? [...value, o.value] : value.filter((x) => x !== o.value))} />
          <span>{o.label}</span>{o.hint && <span className="ml-auto text-[11px] text-fg-muted">{o.hint}</span>}
        </label>
      ))}
    </div>
  );
}

// ---------- Drawer & modal ----------
export function Drawer({ open, onClose, title, subtitle, children, width = "max-w-2xl", footer }: { open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode; width?: string; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => { window.removeEventListener("keydown", h); prev?.focus?.(); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" className={cx("relative flex h-full w-full flex-col border-l border-line-strong bg-ink-850 shadow-2xl outline-none", width)}>
        <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div className="min-w-0"><h2 className="truncate text-lg font-semibold text-white">{title}</h2>{subtitle && <div className="mt-1 text-xs text-fg-muted">{subtitle}</div>}</div>
          <button onClick={onClose} className="rounded p-1 text-fg-muted hover:bg-ink-700 hover:text-white" aria-label="Close panel"><X className="size-5" /></button>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}
export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} aria-hidden />
      <div role="dialog" aria-modal="true" className="relative w-full max-w-lg rounded-lg border border-line-strong bg-ink-850 shadow-2xl">
        <header className="flex items-center justify-between border-b border-line px-5 py-3"><h2 className="font-semibold text-white">{title}</h2><button onClick={onClose} aria-label="Close dialog" className="rounded p-1 text-fg-muted hover:text-white"><X className="size-5" /></button></header>
        <div className="px-5 py-4">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}

// ---------- Data table ----------
export interface Column<T> { key: string; header: string; render?: (row: T) => ReactNode; sort?: (row: T) => string | number; className?: string; search?: (row: T) => string }
export function DataTable<T>({ rows, columns, rowKey, onRowClick, searchable = true, pageSize = 15, toolbar, empty = "No records match", initialSort }: {
  rows: T[]; columns: Column<T>[]; rowKey: (r: T) => string; onRowClick?: (r: T) => void; searchable?: boolean; pageSize?: number; toolbar?: ReactNode; empty?: string; initialSort?: { key: string; dir: "asc" | "desc" };
}) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(initialSort || null);
  const [page, setPage] = useState(0);
  const filtered = useMemo(() => {
    let r = rows;
    if (q) {
      const s = q.toLowerCase();
      r = r.filter((row) => columns.some((c) => String(c.search ? c.search(row) : c.sort ? c.sort(row) : (row as any)[c.key] ?? "").toLowerCase().includes(s)));
    }
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      const get = col?.sort || ((x: T) => (x as any)[sort.key]);
      r = [...r].sort((a, b) => { const va = get(a) ?? "", vb = get(b) ?? ""; const c = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb)); return sort.dir === "asc" ? c : -c; });
    }
    return r;
  }, [rows, q, sort, columns]);
  useEffect(() => setPage(0), [q, rows.length]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const view = filtered.slice(page * pageSize, page * pageSize + pageSize);
  return (
    <div>
      {(searchable || toolbar) && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {searchable && (
            <div className="relative min-w-56 flex-1 md:max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-fg-muted" aria-hidden />
              <input aria-label="Search table" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" className="input pl-8" />
            </div>
          )}
          {toolbar}
          <span className="ml-auto text-xs text-fg-muted">{filtered.length} record{filtered.length === 1 ? "" : "s"}</span>
        </div>
      )}
      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-ink-850 text-fg-muted">
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={cx("whitespace-nowrap px-3 py-2.5 font-mono text-[10.5px] font-medium uppercase tracking-wider", c.className)}>
                  <button className="inline-flex items-center gap-1 hover:text-fg" onClick={() => setSort((s) => (s?.key === c.key ? (s.dir === "asc" ? { key: c.key, dir: "desc" } : null) : { key: c.key, dir: "asc" }))}>
                    {c.header}
                    {sort?.key === c.key ? (sort.dir === "asc" ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />) : <ChevronsUpDown className="size-3 opacity-30" />}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {view.map((r) => (
              <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined} onKeyDown={onRowClick ? (e) => { if (e.key === "Enter") onRowClick(r); } : undefined} tabIndex={onRowClick ? 0 : undefined} className={cx("bg-ink-800/40", onRowClick && "cursor-pointer hover:bg-ink-700/60 focus:bg-ink-700/60")}>
                {columns.map((c) => <td key={c.key} className={cx("px-3 py-2.5 align-top", c.className)}>{c.render ? c.render(r) : String((r as any)[c.key] ?? "—")}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {!view.length && <Empty title={empty} />}
      </div>
      {pages > 1 && (
        <div className="mt-3 flex items-center justify-end gap-2 text-xs text-fg-muted">
          <Button size="sm" variant="ghost" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <span>Page {page + 1} of {pages}</span>
          <Button size="sm" variant="ghost" disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
}

// ---------- Misc ----------
export function Timeline({ items }: { items: { at: string; title: ReactNode; body?: ReactNode; tone?: "ok" | "warn" | "crit" | "info" | "neutral" }[] }) {
  const dot: Record<string, string> = { ok: "bg-ok", warn: "bg-warn", crit: "bg-crit", info: "bg-cyan", neutral: "bg-fg-muted" };
  if (!items.length) return <Empty title="No timeline entries" />;
  return (
    <ol className="relative ml-2 border-l border-line-strong">
      {items.map((it, i) => (
        <li key={i} className="mb-4 ml-4">
          <span className={cx("absolute -left-[5px] mt-1.5 size-2.5 rounded-full ring-4 ring-ink-850", dot[it.tone || "info"])} aria-hidden />
          <div className="font-mono text-[11px] text-fg-muted">{new Date(it.at.replace(" ", "T")).toLocaleString()}</div>
          <div className="text-sm text-fg">{it.title}</div>
          {it.body && <div className="mt-0.5 text-xs text-fg-dim">{it.body}</div>}
        </li>
      ))}
    </ol>
  );
}
export const KV = ({ rows }: { rows: [ReactNode, ReactNode][] }) => (
  <dl className="grid grid-cols-[minmax(110px,auto)_1fr] gap-x-4 gap-y-2 text-sm">
    {rows.map(([k, v], i) => (<div key={i} className="contents"><dt className="text-fg-muted">{k}</dt><dd className="min-w-0 break-words text-fg">{v ?? "—"}</dd></div>))}
  </dl>
);
export const ScoreBar = ({ value, max = 100 }: { value: number | null; max?: number }) => {
  if (value === null || value === undefined) return <span className="text-fg-muted">—</span>;
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const c = pct >= 80 ? "bg-ok" : pct >= 60 ? "bg-warn" : "bg-crit";
  return (
    <div className="flex items-center gap-2" aria-label={`Score ${value}`}>
      <div className="h-1.5 w-20 overflow-hidden rounded bg-ink-600"><div className={cx("h-full", c)} style={{ width: `${pct}%` }} /></div>
      <span className="font-mono text-xs tabular-nums">{value}</span>
    </div>
  );
};
export const Code = ({ children }: { children: ReactNode }) => <code className="rounded bg-ink-700 px-1 py-0.5 font-mono text-[12px] text-cyan">{children}</code>;
export const JsonView = ({ value }: { value: unknown }) => <pre className="max-h-80 overflow-auto rounded-md border border-line bg-ink-950 p-3 font-mono text-[11.5px] leading-relaxed text-fg-dim">{JSON.stringify(value, null, 2)}</pre>;
export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "crit"; children: ReactNode }) {
  const s = { info: "border-cyan/30 bg-cyan/5 text-cyan-100", warn: "border-warn/40 bg-warn/5 text-amber-100", crit: "border-crit/40 bg-crit/5 text-red-100" }[tone];
  return <div className={cx("rounded-md border px-3 py-2 text-xs leading-relaxed", s)}>{children}</div>;
}
export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)} className={cx("relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors disabled:opacity-50", checked ? "border-cyan bg-cyan/30" : "border-line-strong bg-ink-700")}>
      <span className={cx("inline-block size-3.5 rounded-full transition-transform", checked ? "translate-x-4 bg-cyan" : "translate-x-0.5 bg-fg-muted")} />
    </button>
  );
}
