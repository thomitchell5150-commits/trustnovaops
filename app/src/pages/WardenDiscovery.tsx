import { useState } from "react";
import { Play } from "lucide-react";
import { Async, Badge, Button, Card, DataTable, Notice, PageHeader, SimBadge } from "../components/ui";
import { Ref } from "../components/Inspector";
import { useApi, toast } from "../lib/hooks";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { fmtDateTime } from "../lib/format";

const detStr = (d: Record<string, number> | undefined) => (d && Object.keys(d).length ? Object.entries(d).map(([k, v]) => `${k} ${v}`).join(" · ") : "none");

export default function WardenDiscovery() {
  const state = useApi<any>("/warden/overview");
  const { can } = useSession();
  const allowed = can("warden:scan");
  const [progress, setProgress] = useState<{ done: number; total: number; current: string; failed: number; raised: number } | null>(null);
  const running = !!progress && progress.done < progress.total;

  const scanAll = async () => {
    const sources = (state.data?.sources || []).filter((s: any) => s.status === "active");
    if (!sources.length) { toast("No active data sources to scan", "info"); return; }
    let failed = 0, raised = 0;
    setProgress({ done: 0, total: sources.length, current: sources[0].name, failed, raised });
    for (let i = 0; i < sources.length; i++) {
      const s = sources[i];
      setProgress({ done: i, total: sources.length, current: s.name, failed, raised });
      try { const r = await api.post<any>(`/warden/scan/${s.id}`); if (r.previous !== r.classification) raised++; } catch { failed++; }
    }
    setProgress({ done: sources.length, total: sources.length, current: "", failed, raised });
    toast(`Scanned ${sources.length - failed} of ${sources.length} sources${raised ? `; ${raised} reclassified` : ""}${failed ? `; ${failed} failed` : ""}`, failed ? "error" : "ok");
    state.reload();
  };

  return (
    <div>
      <PageHeader eyebrow="WARDEN" title="Data Discovery" description="Scan history for data sources and RAG pipelines. Each scan runs WARDEN detectors over a synthetic sample derived from the source's declared contents — no customer data is read."
        actions={<Button variant="primary" icon={<Play className="size-4" aria-hidden />} loading={running} disabled={!allowed || running || !state.data} title={allowed ? "Scan every active data source sequentially" : "Your role lacks warden:scan"} onClick={scanAll}>Scan all data sources</Button>} />
      <div className="mb-4"><Notice>Scans are SIMULATED: samples are synthetic strings built from each source's declared content types (PII, PHI, CUI, FINANCIAL, SECRET). Results are stored as evidence and can raise a source's classification, never lower it.</Notice></div>
      {progress && (
        <div className="card mb-4 p-4" role="status" aria-live="polite">
          <div className="mb-2 flex justify-between text-xs text-fg-dim">
            <span>{running ? `Scanning ${progress.current}…` : "Scan complete"}</span>
            <span className="font-mono">{progress.done}/{progress.total}{progress.raised ? ` · ${progress.raised} reclassified` : ""}{progress.failed ? ` · ${progress.failed} failed` : ""}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded bg-ink-600" aria-hidden><div className="h-full bg-cyan transition-all" style={{ width: `${(progress.done / progress.total) * 100}%` }} /></div>
        </div>
      )}
      <Card title="Scan history" subtitle="Most recent 50 scans" actions={<SimBadge />}>
        <Async state={state}>{(d) => {
          const names = new Map<string, string>(d.sources.map((s: any) => [s.id, s.name]));
          return (
            <DataTable rows={d.scans} rowKey={(s: any) => s.id} empty="No scans yet — run a scan to populate history" initialSort={{ key: "scannedAt", dir: "desc" }}
              columns={[
                { key: "id", header: "Scan", render: (s: any) => <span className="font-mono text-xs">{s.id}</span> },
                { key: "assetId", header: "Asset", render: (s: any) => <div><Ref type="asset" id={s.assetId} /><div className="mt-1 text-xs text-fg-dim">{names.get(s.assetId) || ""}</div></div>, search: (s: any) => `${s.assetId} ${names.get(s.assetId) || ""}` },
                { key: "classification", header: "Classification", render: (s: any) => <Badge>{s.classification}</Badge> },
                { key: "detections", header: "Detections", render: (s: any) => <span className="font-mono text-xs">{detStr(s.detections)}</span>, sort: (s: any) => Object.values(s.detections || {}).reduce((a: number, b: any) => a + Number(b), 0) },
                { key: "scannedBy", header: "Scanned by", render: (s: any) => <span className="font-mono text-xs">{s.scannedBy}</span> },
                { key: "scannedAt", header: "Scanned at", render: (s: any) => <span className="font-mono text-xs">{fmtDateTime(s.scannedAt)}</span> },
                { key: "eventId", header: "Event", render: (s: any) => (s.eventId ? <Ref type="event" id={s.eventId} /> : "—") },
                { key: "sim", header: "Mode", render: (s: any) => (s.simulated ? <SimBadge /> : <Badge>LIVE</Badge>) },
              ]} />
          );
        }}</Async>
      </Card>
    </div>
  );
}
