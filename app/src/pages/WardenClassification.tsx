import { useState } from "react";
import { ScanSearch } from "lucide-react";
import { Async, Badge, Button, Card, DataTable, KV, Modal, Notice, PageHeader, Select, SimBadge, Field } from "../components/ui";
import { Ref } from "../components/Inspector";
import { useAction, useApi } from "../lib/hooks";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { fmtDateTime, TYPE_LABEL } from "../lib/format";

const CLASSES = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"];
const detStr = (d: Record<string, number> | undefined) => (d && Object.keys(d).length ? Object.entries(d).map(([k, v]) => `${k} ${v}`).join(" · ") : "none");

export default function WardenClassification() {
  const state = useApi<any>("/warden/overview");
  const { can } = useSession();
  const allowed = can("warden:scan");
  const [filter, setFilter] = useState("");
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const { run } = useAction();
  const scan = async (s: any) => {
    setBusy(s.id);
    await run(() => api.post(`/warden/scan/${s.id}`), { onDone: (r) => { setResult({ ...r, name: s.name }); state.reload(); } });
    setBusy(null);
  };
  return (
    <div>
      <PageHeader eyebrow="WARDEN" title="Data Classification" description="Every data source and RAG pipeline with its current classification, the latest WARDEN detections and which agents can reach it. Scans use synthetic samples." />
      <Async state={state}>{(d) => {
        const rows = d.sources.filter((s: any) => !filter || s.classification === filter);
        return (
          <>
            <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {CLASSES.map((c) => {
                const n = d.sources.filter((s: any) => s.classification === c).length;
                return (
                  <button key={c} type="button" aria-pressed={filter === c} onClick={() => setFilter(filter === c ? "" : c)} className={`card flex items-center justify-between p-3 text-left transition-colors hover:border-cyan/50 ${filter === c ? "border-cyan" : ""}`}>
                    <Badge>{c}</Badge><span className="font-display text-3xl text-white">{n}</span>
                  </button>
                );
              })}
            </div>
            <Card title="Classified sources" actions={<SimBadge />}>
              <DataTable rows={rows} rowKey={(s: any) => s.id} empty="No sources for this classification"
                toolbar={<div className="w-48"><Field label="Classification filter">{(id) => <Select id={id} value={filter} onChange={(e) => setFilter(e.target.value)} options={CLASSES} placeholder="All classifications" />}</Field></div>}
                initialSort={{ key: "classification", dir: "desc" }}
                columns={[
                  { key: "id", header: "Source", render: (s: any) => <div><Ref type="asset" id={s.id} /><div className="mt-1 text-fg">{s.name}</div></div>, search: (s: any) => `${s.id} ${s.name}` },
                  { key: "type", header: "Type", render: (s: any) => TYPE_LABEL[s.type] || s.type },
                  { key: "classification", header: "Classification", render: (s: any) => <Badge>{s.classification}</Badge>, sort: (s: any) => CLASSES.indexOf(s.classification) },
                  { key: "det", header: "Detections (latest scan)", render: (s: any) => <span className="font-mono text-xs">{s.latestScan ? detStr(s.latestScan.detections) : "not scanned"}</span>, sort: (s: any) => (s.latestScan ? Object.values(s.latestScan.detections || {}).reduce((a: number, b: any) => a + Number(b), 0) : -1) },
                  { key: "scanned", header: "Last scanned", render: (s: any) => <span className="font-mono text-xs">{s.latestScan ? fmtDateTime(s.latestScan.scannedAt) : "—"}</span>, sort: (s: any) => s.latestScan?.scannedAt || "" },
                  { key: "agents", header: "Agents with access", render: (s: any) => s.agentsWithAccess.length ? <div className="flex flex-wrap gap-1">{s.agentsWithAccess.map((g: any) => <Ref key={g.id} type="asset" id={g.id} label={g.name} />)}</div> : <span className="text-fg-muted">none</span>, sort: (s: any) => s.agentsWithAccess.length },
                  { key: "act", header: "Action", render: (s: any) => <Button size="sm" icon={<ScanSearch className="size-3.5" aria-hidden />} loading={busy === s.id} disabled={!allowed || (!!busy && busy !== s.id)} title={allowed ? "Run a WARDEN scan on a synthetic sample" : "Your role lacks warden:scan"} onClick={() => scan(s)} aria-label={`Scan ${s.name}`}>Scan</Button> },
                ]} />
            </Card>
          </>
        );
      }}</Async>
      <ScanResult result={result} onClose={() => setResult(null)} />
    </div>
  );
}

function ScanResult({ result, onClose }: { result: any; onClose: () => void }) {
  if (!result) return null;
  const raised = result.previous !== result.classification;
  return (
    <Modal open onClose={onClose} title={<span className="flex items-center gap-2">Scan result <SimBadge /></span>} footer={<Button onClick={onClose}>Close</Button>}>
      <div className="space-y-4">
        <div className="text-sm text-white">{result.name}</div>
        {raised ? <Notice tone="warn">Reclassified {result.previous} → {result.classification}. A classification.raised event was emitted.</Notice> : <Notice>Classification unchanged ({result.classification}).</Notice>}
        <KV rows={[
          ["Scan ID", <span className="font-mono text-xs">{result.id}</span>],
          ["Classification", <Badge>{result.classification}</Badge>],
          ["Labels", result.labels.length ? <div className="flex flex-wrap gap-1">{result.labels.map((l: string) => <Badge key={l} tone="info">{l}</Badge>)}</div> : "none"],
          ["Detections", <span className="font-mono text-xs">{detStr(result.counts)}</span>],
          ["Evidence", result.evidenceId ? <Ref type="evidence" id={result.evidenceId} /> : "—"],
        ]} />
        <div><div className="label mb-1">Redacted synthetic sample</div><pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-md border border-line bg-ink-950 p-3 font-mono text-[12px] text-fg-dim">{result.sampleRedacted}</pre></div>
      </div>
    </Modal>
  );
}
