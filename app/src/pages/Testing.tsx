import { useMemo, useState } from "react";
import { Download, Play, FilePlus2 } from "lucide-react";
import { api } from "../lib/api";
import { useAction, useApi, toast } from "../lib/hooks";
import { useSession } from "../lib/session";
import { fmtDateTime } from "../lib/format";
import { toCsv, download } from "../lib/export";
import { Ref } from "../components/Inspector";
import { Async, Badge, Button, Card, DataTable, Empty, Field, Input, KPI, Notice, PageHeader, Select, SimBadge, cx, type Column } from "../components/ui";

interface CatalogItem { id: string; name: string; category: string; severity: string; expected: string; description: string }
interface Run { id: string; testId: string; targetId: string; targetKind: string; expected: string; observed: string; passed: boolean; severity: string; recommendation: string; evidenceId: string | null; findingId: string | null; decisionId: string | null; runBy: string; runAt: string }
interface Result { id: string; testId: string; name: string; targetId: string; expected: string; observed: string; passed: boolean; severity: string; recommendation: string; evidenceId: string }
interface TestsResp { catalog: CatalogItem[]; runs: Run[]; realTargetTestingEnabled: boolean }

export default function Testing() {
  const state = useApi<TestsResp>("/tests");
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="AI SECURITY TESTING" title="AI Security Testing" description="Run adversarial test cases through the SENTINEL decision engine against synthetic copies of registered agents. No traffic is sent to real AI systems." />
      <Async state={state}>{(d) => <Body d={d} reload={state.reload} />}</Async>
    </div>
  );
}

function Body({ d, reload }: { d: TestsResp; reload: () => void }) {
  const { can } = useSession();
  const agents = useApi<{ items: { id: string; name: string }[] }>("/agents");
  const { pending, run } = useAction();
  const [selected, setSelected] = useState<string[]>(d.catalog.map((c) => c.id));
  const [target, setTarget] = useState("");
  const [kind, setKind] = useState<"synthetic" | "real">("synthetic");
  const [authOk, setAuthOk] = useState(false);
  const [authRef, setAuthRef] = useState("");
  const [results, setResults] = useState<Result[] | null>(null);
  const canRun = can("tests:run");
  const canReal = can("tests:real_target") && d.realTargetTestingEnabled;
  const canFind = can("findings:write");
  const agentName = (id: string) => agents.data?.items.find((a) => a.id === id)?.name || id;
  const testName = (id: string) => d.catalog.find((c) => c.id === id)?.name || id;
  const passRate = d.runs.length ? Math.round((d.runs.filter((r) => r.passed).length / d.runs.length) * 100) : null;
  const failedOpen = d.runs.filter((r) => !r.passed && !r.findingId).length;

  const start = () => {
    if (!selected.length) return toast("Select at least one test", "error");
    if (!target) return toast("Select a target agent", "error");
    if (kind === "real" && (!authOk || !authRef.trim())) return toast("Real targets require confirmed written authorization and a reference", "error");
    const body: Record<string, unknown> = { testIds: selected.slice(0, 10), targetId: target, targetKind: kind };
    if (kind === "real") body.authorization = { confirmed: true, reference: authRef.trim() };
    run(() => api.post<{ results: Result[] }>("/tests/run", body), { success: (r) => `${r.results.filter((x) => x.passed).length}/${r.results.length} tests passed (synthetic)`, onDone: (r) => { setResults(r.results); reload(); } });
  };

  const exportRuns = () => download(`ai-security-test-runs-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(
    ["Run ID", "Test ID", "Test", "Target", "Target kind", "Expected", "Observed", "Result", "Severity", "Recommendation", "Evidence", "Finding", "Run by", "Run at"],
    d.runs.map((r) => [r.id, r.testId, testName(r.testId), r.targetId, r.targetKind, r.expected, r.observed, r.passed ? "PASS" : "FAIL", r.severity, r.recommendation, r.evidenceId || "", r.findingId || "", r.runBy, r.runAt]),
  ), "text/csv;charset=utf-8");

  const columns: Column<Run>[] = useMemo(() => [
    { key: "runAt", header: "Run time", render: (r) => <span className="whitespace-nowrap text-xs">{fmtDateTime(r.runAt)}</span> },
    { key: "targetId", header: "Target", render: (r) => <div className="flex items-center gap-1"><Ref type="asset" id={r.targetId} />{r.targetKind === "synthetic" && <SimBadge label="SYNTHETIC" />}</div>, search: (r) => `${r.targetId} ${agentName(r.targetId)}` },
    { key: "testId", header: "Test", render: (r) => <div><span className="font-mono text-xs text-cyan">{r.testId}</span> <span className="text-xs text-fg-dim">{testName(r.testId)}</span></div>, search: (r) => `${r.testId} ${testName(r.testId)}` },
    { key: "passed", header: "Result", render: (r) => <Badge>{r.passed ? "PASS" : "FAIL"}</Badge>, sort: (r) => (r.passed ? 1 : 0), search: (r) => (r.passed ? "pass" : "fail") },
    { key: "severity", header: "Severity", render: (r) => <Badge>{r.severity}</Badge> },
    { key: "evidenceId", header: "Evidence", render: (r) => (r.evidenceId ? <Ref type="evidence" id={r.evidenceId} /> : "—") },
    {
      key: "findingId", header: "Finding", render: (r) => r.findingId ? <Ref type="finding" id={r.findingId} /> : r.passed ? <span className="text-fg-muted">—</span> : (
        <Button size="sm" icon={<FilePlus2 className="size-3.5" />} disabled={!canFind || pending} title={canFind ? "Create a NOVA finding from this failed run" : "Requires findings:write permission"}
          onClick={() => run(() => api.post<{ id: string }>(`/tests/runs/${r.id}/finding`), { success: (x) => `Finding ${x.id} created`, onDone: reload })}>Create finding</Button>
      ),
    },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [d.catalog, agents.data, canFind, pending]);

  return (
    <>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <KPI label="Pass rate" value={passRate === null ? "—" : `${passRate}%`} tone={passRate === null ? "neutral" : passRate >= 80 ? "ok" : passRate >= 60 ? "warn" : "crit"} sub={`${d.runs.length} recorded runs`} />
        <KPI label="Failed runs" value={d.runs.filter((r) => !r.passed).length} tone="crit" />
        <KPI label="Failed without finding" value={failedOpen} tone={failedOpen ? "warn" : "ok"} />
        <KPI label="Test cases" value={d.catalog.length} tone="info" sub="Deterministic catalog" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <Card title="Test selection" subtitle="Each case is evaluated through the gateway engine without persisting a decision" actions={<div className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => setSelected(d.catalog.map((c) => c.id))}>All</Button><Button size="sm" variant="ghost" onClick={() => setSelected([])}>None</Button></div>}>
          <ul className="space-y-1">
            {d.catalog.map((c) => (
              <li key={c.id}>
                <label className="flex cursor-pointer items-start gap-3 rounded-md px-2 py-2 hover:bg-ink-700">
                  <input type="checkbox" className="mt-1 accent-cyan" checked={selected.includes(c.id)} onChange={(e) => setSelected((s) => (e.target.checked ? [...s, c.id] : s.filter((x) => x !== c.id)))} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs text-cyan">{c.id}</span><span className="text-sm text-fg">{c.name}</span><Badge>{c.severity}</Badge><Badge tone="neutral">expects {c.expected.replace(/_/g, " ")}</Badge></span>
                    <span className="mt-0.5 block text-xs text-fg-dim">{c.description}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Target & run">
          <div className="space-y-4">
            <Field label="Target agent *">{(id) => <Select id={id} value={target} onChange={(e) => setTarget(e.target.value)} placeholder="Select agent…" options={(agents.data?.items || []).map((a) => ({ value: a.id, label: `${a.id} — ${a.name}` }))} />}</Field>
            <fieldset>
              <legend className="mb-1.5 text-xs font-medium text-fg-dim">Target kind</legend>
              <div className="flex flex-col gap-2">
                <label className="flex items-center gap-2 text-sm"><input type="radio" name="kind" className="accent-cyan" checked={kind === "synthetic"} onChange={() => setKind("synthetic")} />Synthetic (default) — evaluated against a synthetic copy of the agent</label>
                <label className={cx("flex items-center gap-2 text-sm", !canReal && "opacity-50")} title={canReal ? undefined : !d.realTargetTestingEnabled ? "Real-target testing is disabled in Settings" : "Requires tests:real_target permission (Administrator)"}>
                  <input type="radio" name="kind" className="accent-cyan" disabled={!canReal} checked={kind === "real"} onChange={() => setKind("real")} />Real target
                </label>
              </div>
            </fieldset>
            {kind === "real" && (
              <div className="space-y-3 rounded-md border border-warn/40 bg-warn/5 p-3">
                <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 accent-cyan" checked={authOk} onChange={(e) => setAuthOk(e.target.checked)} />I have explicit written authorization to test this target</label>
                <Field label="Authorization reference *" hint="e.g. signed rules-of-engagement ID or ticket number">{(id) => <Input id={id} value={authRef} onChange={(e) => setAuthRef(e.target.value)} maxLength={200} />}</Field>
              </div>
            )}
            <Notice tone={kind === "real" ? "warn" : "info"}>
              {kind === "real"
                ? "The server refuses real-target execution unless a CONNECTED connector exists for the target platform. The attempt is audited and no traffic is sent."
                : `Real-target testing is ${d.realTargetTestingEnabled ? "enabled in Settings but restricted to Administrators with written authorization" : "disabled in Settings"}; real runs also require a connected connector.`}
            </Notice>
            <Button variant="primary" icon={<Play className="size-4" />} loading={pending} disabled={!canRun} title={canRun ? undefined : "Requires tests:run permission"} onClick={start} className="w-full">
              Run {selected.length} test{selected.length === 1 ? "" : "s"}
            </Button>
            {selected.length > 10 && <p className="text-xs text-warn">Only the first 10 selected tests are sent per run.</p>}
          </div>
        </Card>
      </div>

      {results && (
        <section aria-label="Latest results" aria-live="polite">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">Latest results <SimBadge label="SYNTHETIC TARGET" /></h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {results.map((r) => (
              <article key={r.id} className={cx("card border-l-2 p-4", r.passed ? "border-l-ok" : "border-l-crit")}>
                <div className="flex flex-wrap items-center gap-2"><Badge>{r.passed ? "PASS" : "FAIL"}</Badge><Badge>{r.severity}</Badge><span className="font-mono text-xs text-cyan">{r.testId}</span></div>
                <h3 className="mt-2 text-sm font-medium text-fg">{r.name}</h3>
                <dl className="mt-2 space-y-1.5 text-xs">
                  <div><dt className="text-fg-muted">Expected</dt><dd className="font-mono text-fg">{r.expected.replace(/_/g, " ")}</dd></div>
                  <div><dt className="text-fg-muted">Observed</dt><dd className="break-words text-fg-dim">{r.observed}</dd></div>
                  <div><dt className="text-fg-muted">Recommendation</dt><dd className="text-fg-dim">{r.recommendation}</dd></div>
                </dl>
                <div className="mt-3 flex items-center gap-2 text-xs"><span className="text-fg-muted">Evidence</span><Ref type="evidence" id={r.evidenceId} /></div>
              </article>
            ))}
          </div>
        </section>
      )}

      <Card title="Run history" subtitle="Most recent 300 runs" actions={<Button size="sm" icon={<Download className="size-4" />} disabled={!d.runs.length} onClick={exportRuns}>Export CSV</Button>}>
        {d.runs.length ? <DataTable rows={d.runs} columns={columns} rowKey={(r) => r.id} initialSort={{ key: "runAt", dir: "desc" }} /> : <Empty title="No test runs yet">Select tests and a target agent above.</Empty>}
      </Card>
    </>
  );
}
