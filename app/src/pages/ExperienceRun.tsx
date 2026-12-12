import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, CheckCircle2, CircleAlert, Download, FastForward, GitMerge, Info, LayoutDashboard, FolderSearch, Play, RotateCcw, XCircle } from "lucide-react";
import { api } from "../lib/api";
import { useAction } from "../lib/hooks";
import { useSession } from "../lib/session";
import { fmtDateTime } from "../lib/format";
import { reportCsv, reportPdf, type Report } from "../lib/export";
import { Ref } from "../components/Inspector";
import { Badge, Button, Card, Code, Empty, Notice, PageHeader, SimBadge, cx } from "../components/ui";
import { DEMOS } from "./Experience";

interface Step { n: number; title: string; module: string; status: "pass" | "fail" | "warn" | "info"; detail: string; refs: { type: string; id: string; label?: string }[] }
interface Result { demo: number; ranAt: string; steps: Step[]; correlationId: string; before?: Record<string, number>; after?: Record<string, number>; investigationId?: string; agentId?: string; decision?: any; report?: Report }

const STATUS_META: Record<Step["status"], { label: string; tone: "ok" | "crit" | "warn" | "info"; icon: typeof CheckCircle2; ring: string }> = {
  pass: { label: "PASS", tone: "ok", icon: CheckCircle2, ring: "border-ok text-ok" },
  fail: { label: "BLOCKED / FAIL", tone: "crit", icon: XCircle, ring: "border-crit text-crit" },
  warn: { label: "WARN", tone: "warn", icon: CircleAlert, ring: "border-warn text-warn" },
  info: { label: "INFO", tone: "info", icon: Info, ring: "border-cyan text-cyan" },
};
const METRICS: [string, string][] = [["blockedActions", "Blocked actions"], ["openInvestigations", "Open investigations"], ["evidenceRecords", "Evidence records"]];

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export default function ExperienceRun() {
  const { n = "1" } = useParams();
  const num = Number(n);
  const demo = DEMOS.find((d) => d.n === num);
  const { can } = useSession();
  const allowed = can("demos:run");
  const { pending, run } = useAction();
  const [result, setResult] = useState<Result | null>(null);
  const [shown, setShown] = useState(0);
  const timer = useRef<number | null>(null);

  const stop = () => { if (timer.current) { window.clearInterval(timer.current); timer.current = null; } };
  useEffect(() => { stop(); setResult(null); setShown(0); return stop; }, [num]);

  const start = () => run(() => api.post<Result>(`/demos/${num}/run`), {
    success: `Demo ${num} completed`,
    onDone: (r) => {
      stop();
      setResult(r);
      if (reducedMotion()) { setShown(r.steps.length); return; }
      setShown(1);
      timer.current = window.setInterval(() => setShown((s) => { if (s >= r.steps.length) { stop(); return s; } return s + 1; }), 450);
    },
  });
  const showAll = () => { stop(); if (result) setShown(result.steps.length); };

  if (!demo) return <div><PageHeader eyebrow="EXPERIENCE CENTER" title="Unknown demo" /><Empty title="This demo does not exist"><Link to="/experience" className="link">Back to Experience Center</Link></Empty></div>;

  const prev = DEMOS.find((d) => d.n === num - 1);
  const next = DEMOS.find((d) => d.n === num + 1);
  const done = result && shown >= result.steps.length;

  return (
    <div>
      <Link to="/experience" className="link mb-3 inline-flex items-center gap-1 text-sm"><ArrowLeft className="size-4" aria-hidden />Experience Center</Link>
      <PageHeader
        eyebrow={`EXPERIENCE CENTER · DEMO ${demo.n}${demo.flagship ? " · FLAGSHIP" : ""}`}
        title={demo.title}
        description={demo.tagline}
        actions={<>
          {prev && <Link to={`/experience/${prev.n}`} className="link inline-flex items-center gap-1 text-sm"><ArrowLeft className="size-4" aria-hidden />Demo {prev.n}</Link>}
          {next && <Link to={`/experience/${next.n}`} className="link inline-flex items-center gap-1 text-sm">Demo {next.n}<ArrowRight className="size-4" aria-hidden /></Link>}
        </>}
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4">
          <Card title="Scenario" actions={<SimBadge />}>
            <div className="space-y-3 text-sm text-fg-dim">{demo.narrative.map((p, i) => <p key={i}>{p}</p>)}</div>
            <div className="mt-4 flex flex-wrap gap-1.5">{demo.modules.map((m) => <Badge key={m} tone="neutral">{m}</Badge>)}</div>
          </Card>
          <Card title="Run">
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" icon={result ? <RotateCcw className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />} loading={pending} disabled={!allowed} title={allowed ? undefined : "Executive viewers have read-only access and cannot run demos"} onClick={start}>{result ? "Run again" : "Run demo"}</Button>
                {result && !done && <Button variant="ghost" icon={<FastForward className="size-4" aria-hidden />} onClick={showAll}>Show all</Button>}
              </div>
              {!allowed && <Notice>Your role (read-only executive viewer) cannot run guided demos, because running a demo writes records into the tenant. Ask an analyst, engineer, compliance officer or administrator to run it, then review the resulting records.</Notice>}
              <Notice tone="warn">Running creates real, synthetic-labeled records in this tenant (decisions, events, evidence{demo.n === 5 ? ", an agent and an investigation" : demo.n === 3 ? ", findings and remediation" : demo.n === 4 ? " and a report" : ""}). No external system is contacted.</Notice>
              {result && (
                <div className="space-y-1.5 text-xs text-fg-dim">
                  <div>Ran {fmtDateTime(result.ranAt)}</div>
                  <div className="flex flex-wrap items-center gap-2">Correlation <Code>{result.correlationId}</Code>
                    <Link to={`/nova/events?correlation=${encodeURIComponent(result.correlationId)}`} className="link inline-flex items-center gap-1"><GitMerge className="size-3.5" aria-hidden />View correlated events</Link>
                  </div>
                </div>
              )}
            </div>
          </Card>
          {demo.pipeline && !result && (
            <Card title="Pipeline">
              <ol className="space-y-1 text-sm">{demo.pipeline.map((s, i) => <li key={s} className="flex gap-2"><span className="w-6 font-mono text-[11px] text-brand">{String(i + 1).padStart(2, "0")}</span><span className="text-fg-dim">{s}</span></li>)}</ol>
            </Card>
          )}
        </div>

        <div className="space-y-4 xl:col-span-2">
          <Card title="Traceable pipeline" subtitle={result ? `${Math.min(shown, result.steps.length)} of ${result.steps.length} steps` : "Run the demo to see each step and the records it creates"}>
            {!result ? <Empty title={pending ? "Running…" : "Not run yet"} /> : (
              <ol className="relative" aria-live="polite">
                {result.steps.slice(0, shown).map((s, i) => {
                  const m = STATUS_META[s.status] || STATUS_META.info;
                  const Icon = m.icon;
                  const last = i === result.steps.length - 1;
                  return (
                    <li key={s.n} className="relative flex gap-4 pb-5">
                      {!last && <span className="absolute left-[15px] top-8 h-[calc(100%-1.5rem)] w-px bg-line-strong" aria-hidden />}
                      <span className={cx("relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full border-2 bg-ink-850 font-mono text-[11px]", m.ring)}><Icon className="size-4" aria-hidden /></span>
                      <div className="min-w-0 flex-1 rounded-md border border-line bg-ink-850/60 p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] text-fg-muted">STEP {String(s.n).padStart(2, "0")}</span>
                          <Badge tone="info">{s.module}</Badge>
                          <Badge tone={m.tone}>{m.label}</Badge>
                        </div>
                        <h3 className="mt-1.5 text-sm font-semibold text-white">{s.title}</h3>
                        <p className="mt-0.5 text-xs text-fg-dim">{s.detail}</p>
                        {s.refs.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{s.refs.map((r, j) => <Ref key={`${r.type}:${r.id}:${j}`} type={r.type} id={r.id} label={r.label ? `${r.type}: ${r.label}` : `${r.type}: ${r.id}`} />)}</div>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>

          {done && result.before && result.after && (
            <Card title="Executive dashboard impact" subtitle="Tenant metrics captured before and after this run">
              <div className="grid gap-3 sm:grid-cols-3">
                {METRICS.map(([k, label]) => {
                  const b = result.before![k] ?? 0, a = result.after![k] ?? 0, d = a - b;
                  return (
                    <div key={k} className="rounded-md border border-line bg-ink-850 p-3">
                      <div className="label">{label}</div>
                      <div className="mt-1 flex items-baseline gap-2 font-display text-3xl tracking-wide text-white"><span className="text-fg-muted">{b}</span><ArrowRight className="size-4 self-center text-fg-muted" aria-label="to" /><span>{a}</span></div>
                      <div className={cx("font-mono text-xs", d > 0 ? "text-cyan" : "text-fg-muted")}>{d > 0 ? `+${d}` : d}</div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link to="/dashboard" className="inline-flex items-center gap-2 rounded-md border border-line-strong bg-ink-700 px-3.5 py-2 text-sm text-fg hover:border-cyan/60"><LayoutDashboard className="size-4" aria-hidden />Open dashboard</Link>
                {result.investigationId && <Link to={`/nova/investigations/${result.investigationId}`} className="inline-flex items-center gap-2 rounded-md border border-cyan bg-cyan px-3.5 py-2 text-sm font-semibold text-ink-950 hover:bg-cyan/90"><FolderSearch className="size-4" aria-hidden />Open investigation {result.investigationId}</Link>}
              </div>
            </Card>
          )}

          {done && result.report && (
            <Card title={result.report.title} subtitle={`${result.report.id} · SHA-256 ${result.report.sha256?.slice(0, 16) ?? ""}…`} actions={result.report.demo ? <SimBadge label="DEMO REPORT" /> : undefined}>
              <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {result.report.summary.map((s) => <div key={s.label} className="rounded border border-line bg-ink-850 px-3 py-2"><div className="label">{s.label}</div><div className="mt-0.5 font-mono text-sm text-white">{s.value}</div></div>)}
              </div>
              <p className="mb-3 text-xs text-fg-muted">{result.report.disclaimer}</p>
              <div className="flex flex-wrap gap-2">
                <Button icon={<Download className="size-4" aria-hidden />} onClick={() => reportCsv(result.report!)}>Download CSV</Button>
                <Button icon={<Download className="size-4" aria-hidden />} onClick={() => reportPdf(result.report!)}>Download PDF</Button>
              </div>
            </Card>
          )}

          {done && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {prev ? <Link to={`/experience/${prev.n}`} className="link inline-flex items-center gap-1 text-sm"><ArrowLeft className="size-4" aria-hidden />Demo {prev.n}: {prev.title}</Link> : <span />}
              {next ? <Link to={`/experience/${next.n}`} className="link inline-flex items-center gap-1 text-sm">Demo {next.n}: {next.title}<ArrowRight className="size-4" aria-hidden /></Link> : <Link to="/experience" className="link text-sm">Back to all demos</Link>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
