import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, UserCheck } from "lucide-react";
import { api } from "../lib/api";
import { useApi } from "../lib/hooks";
import { useSession } from "../lib/session";
import { fmtAgo, fmtDateTime, ROLE_LABEL } from "../lib/format";
import { Ref } from "../components/Inspector";
import { Async, Badge, Button, Card, DataTable, Empty, ErrorState, KPI, Notice, PageHeader, ScoreBar, Spinner, type Column } from "../components/ui";
import { AssessmentDrawer, HUMAN_NOTE, ResidualBadge, type Assessment, type AssessmentDetail, type AssessmentReview } from "./TrustAssessments";

type HistoryRow = AssessmentReview & { assessmentName: string; assetId: string; assetName: string };

export default function Approvals() {
  const list = useApi<{ items: Assessment[] }>("/assessments");
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <div>
      <PageHeader eyebrow="MISSION ASSURANCE AI" title="Approvals" description="Deployment trust assessments awaiting a human decision, and the full decision history across all assessments." actions={<Link to="/sentinel"><Button icon={<ExternalLink className="size-4" aria-hidden />}>Runtime approval queue</Button></Link>} />
      <div className="mb-4 grid gap-3 lg:grid-cols-2">
        <Notice><UserCheck className="mr-1 inline size-3.5" aria-hidden />{HUMAN_NOTE}</Notice>
        <Notice>Runtime requests that SENTINEL AI returns as REQUIRE_APPROVAL are approved or rejected in the <Link className="link" to="/sentinel">SENTINEL AI gateway approval queue</Link>, not here.</Notice>
      </div>
      <Async state={list}>{(d) => <Body items={d.items} onOpen={setOpenId} reloadKey={list.data} />}</Async>
      {openId && <AssessmentDrawer id={openId} onClose={() => setOpenId(null)} onChanged={list.reload} />}
    </div>
  );
}

function Body({ items, onOpen, reloadKey }: { items: Assessment[]; onOpen: (id: string) => void; reloadKey: unknown }) {
  const { session, can } = useSession();
  const queue = items.filter((a) => a.status === "PENDING REVIEW");
  const [history, setHistory] = useState<HistoryRow[] | null>(null);
  const [err, setErr] = useState<Error | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setErr(null);
    Promise.all(items.map((a) => api.get<AssessmentDetail>(`/assessments/${a.id}`)))
      .then((ds) => { if (live) setHistory(ds.flatMap((d) => d.reviews.map((r) => ({ ...r, assessmentName: d.assessment.name, assetId: d.assessment.assetId, assetName: items.find((x) => x.id === d.assessment.id)?.asset?.name || d.assessment.assetId }))).sort((x, y) => y.createdAt.localeCompare(x.createdAt))); })
      .catch((e) => live && setErr(e));
    return () => { live = false; };
  }, [items, reloadKey, tick]);

  const queueCols: Column<Assessment>[] = [
    { key: "id", header: "ID", render: (a) => <span className="font-mono text-xs text-cyan">{a.id}</span> },
    { key: "name", header: "Assessment" },
    { key: "asset", header: "Asset", sort: (a) => a.asset?.name || a.assetId, render: (a) => <Ref type="asset" id={a.assetId} label={a.asset?.name || a.assetId} /> },
    { key: "version", header: "Version", sort: (a) => a.version, render: (a) => `v${a.version}` },
    { key: "readiness", header: "Readiness", sort: (a) => a.readiness, render: (a) => <ScoreBar value={a.readiness} /> },
    { key: "residualRisk", header: "Residual", render: (a) => <ResidualBadge value={a.residualRisk} /> },
    { key: "requiredApprovals", header: "Required approvals", sort: (a) => (a.requiredApprovals || []).join(","), render: (a) => <div className="flex flex-wrap gap-1">{(a.requiredApprovals || []).map((r) => <Badge key={r} tone="info">{r}</Badge>)}</div> },
    { key: "updatedAt", header: "Waiting", sort: (a) => a.updatedAt, render: (a) => <span className="text-xs text-fg-dim">{fmtAgo(a.updatedAt)}</span> },
    { key: "you", header: "Your action", sort: () => 0, render: (a) => a.createdBy === session?.user?.id ? <Badge tone="neutral" title="Separation of duties">Assessor — cannot decide</Badge> : can("assurance:decide") ? <Button size="sm" variant="primary" onClick={(e) => { e.stopPropagation(); onOpen(a.id); }}>Review</Button> : <span className="text-xs text-fg-muted">View only</span> },
  ];
  const histCols: Column<HistoryRow>[] = [
    { key: "createdAt", header: "Decided at", render: (r) => <span className="whitespace-nowrap text-xs">{fmtDateTime(r.createdAt)}</span> },
    { key: "assessmentName", header: "Assessment", render: (r) => <div><div className="text-fg">{r.assessmentName}</div><div className="font-mono text-[11px] text-fg-muted">{r.assessmentId}</div></div> },
    { key: "assetName", header: "Asset", render: (r) => <Ref type="asset" id={r.assetId} label={r.assetName} /> },
    { key: "assessmentVersion", header: "Version", sort: (r) => r.assessmentVersion, render: (r) => `v${r.assessmentVersion}` },
    { key: "decision", header: "Decision", render: (r) => <Badge>{r.decision}</Badge> },
    { key: "reviewer", header: "Reviewer", render: (r) => <div><div>{r.reviewer}</div><div className="text-[11px] text-fg-muted">{ROLE_LABEL[r.reviewerRole] || r.reviewerRole}</div></div> },
    { key: "rationale", header: "Rationale", render: (r) => <span className="line-clamp-2 max-w-sm text-xs text-fg-dim" title={r.rationale}>{r.rationale}</span> },
    { key: "conditions", header: "Conditions", sort: (r) => r.conditions?.length || 0, render: (r) => (r.conditions?.length ? <span className="text-xs">{r.conditions.length}</span> : <span className="text-fg-muted">—</span>) },
    { key: "evidenceId", header: "Evidence", render: (r) => (r.evidenceId ? <Ref type="evidence" id={r.evidenceId} /> : "—") },
  ];
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <KPI label="Awaiting decision" value={queue.length} tone={queue.length ? "warn" : "ok"} />
        <KPI label="Approved" value={items.filter((a) => a.status === "APPROVED").length} tone="ok" />
        <KPI label="Conditionally approved" value={items.filter((a) => a.status === "CONDITIONALLY APPROVED").length} tone="warn" />
        <KPI label="Rejected" value={items.filter((a) => a.status === "REJECTED").length} tone="crit" />
      </div>
      <Card title="Review queue" subtitle="Assessments in PENDING REVIEW. Open one to record a decision against its current version.">
        {queue.length ? <DataTable rows={queue} columns={queueCols} rowKey={(a) => a.id} onRowClick={(a) => onOpen(a.id)} initialSort={{ key: "updatedAt", dir: "asc" }} /> : <Empty title="No assessments awaiting review" />}
      </Card>
      <Card title="Decision history" subtitle="Every recorded human decision across all assessments and versions">
        {err ? <ErrorState error={err} onRetry={() => setTick((x) => x + 1)} /> : !history ? <Spinner label="Loading decision history…" /> : history.length ? (
          <DataTable rows={history} columns={histCols} rowKey={(r) => String(r.id)} onRowClick={(r) => onOpen(r.assessmentId)} initialSort={{ key: "createdAt", dir: "desc" }} />
        ) : <Empty title="No decisions recorded yet" />}
      </Card>
    </div>
  );
}
