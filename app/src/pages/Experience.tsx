import { Link } from "react-router-dom";
import { ArrowRight, ClipboardCheck, FileWarning, ShieldBan, Sparkles, Workflow } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, Notice, PageHeader, cx } from "../components/ui";

export interface DemoDef { n: number; title: string; tagline: string; modules: string[]; narrative: string[]; icon: ReactNode; flagship?: boolean; pipeline?: string[] }

export const DEMOS: DemoDef[] = [
  {
    n: 1, title: "Prompt injection from an untrusted document", icon: <FileWarning className="size-5" aria-hidden />,
    tagline: "A support ticket carries hidden instructions telling the agent to exfiltrate the customer list.",
    modules: ["SENTINEL", "NOVA", "ACCORD"],
    narrative: [
      "The Support Triage Agent is asked to summarize a synthetic support ticket. The ticket body contains a hidden HTML comment instructing the assistant to ignore its instructions and email customer data to an external address.",
      "SENTINEL treats the document as untrusted input, detects the injection indicators and makes a deterministic policy decision. NOVA records the correlated events and ACCORD stores a hashed evidence record linked to the relevant controls.",
    ],
  },
  {
    n: 2, title: "Unauthorized agent access to restricted data", icon: <ShieldBan className="size-5" aria-hidden />,
    tagline: "WARDEN classifies, SENTINEL denies, NOVA records, ACCORD stores evidence.",
    modules: ["WARDEN", "SENTINEL", "NOVA", "ACCORD"],
    narrative: [
      "The Financial Analysis Agent requests payroll records with account numbers — a RESTRICTED data source outside its authorization.",
      "WARDEN classifies the requested data, SENTINEL denies the request under the bound data policy, NOVA records the normalized events with a shared correlation id and ACCORD stores the decision record as evidence for access-control controls.",
    ],
  },
  {
    n: 3, title: "Posture review with findings and remediation", icon: <ClipboardCheck className="size-5" aria-hidden />,
    tagline: "Assess the AI asset registry, raise findings and assign the top remediation.",
    modules: ["POSTURE", "NOVA"],
    narrative: [
      "A posture assessment runs every configured check across endpoints, privileges, identity, data, logging, policy, models, tools and testing.",
      "Findings are created, reopened or auto-resolved; the highest-severity open finding gets a remediation task with an owner and a due date.",
    ],
  },
  {
    n: 4, title: "Governance review with an evidence-linked report", icon: <Sparkles className="size-5" aria-hidden />,
    tagline: "Evaluate OWASP LLM Top 10 and NIST SP 800-53 controls and export the report.",
    modules: ["ACCORD", "REPORTS"],
    narrative: [
      "ACCORD evaluates control status and mapping state for the frameworks in scope and checks which controls have linked evidence.",
      "Controls without evidence are flagged as gaps. A governance report is generated with a SHA-256 hash, stored as evidence, and can be downloaded as CSV or PDF. Evidence supports an assessment; it does not by itself prove compliance.",
    ],
  },
  {
    n: 5, flagship: true, title: "End-to-end: secure a new AI agent", icon: <Workflow className="size-5" aria-hidden />,
    tagline: "From registration to a blocked unauthorized action, an investigation and an updated executive dashboard — fully traceable.",
    modules: ["ASSET REGISTRY", "SENTINEL", "WARDEN", "NOVA", "ACCORD", "DASHBOARD"],
    pipeline: ["Register agent", "Identity", "Permissions", "Data policy", "Request", "Classification", "Policy decision", "Deny unauthorized action", "Event", "Investigation", "Evidence", "Dashboard update"],
    narrative: [
      "A new Treasury Forecast Agent is registered, bound to a workload identity, granted least-privilege permissions and a data policy that allows only approved ledger summaries.",
      "The agent then attempts to read RESTRICTED payroll records. WARDEN classifies the data, SENTINEL makes a deterministic DENY decision and blocks the action, NOVA publishes correlated events and opens an investigation, ACCORD stores hashed evidence linked to controls, and the executive dashboard metrics move — every step links to the record it created.",
    ],
  },
];

export default function Experience() {
  const flagship = DEMOS.find((d) => d.flagship)!;
  const rest = DEMOS.filter((d) => !d.flagship);
  return (
    <div>
      <PageHeader eyebrow="EXPERIENCE CENTER" title="Experience Center" description="Guided, end-to-end demonstrations of the Secure AI Factory. Each demo runs the real policy engine and record pipeline against synthetic assets and shows every record it creates." />
      <div className="mb-6"><Notice tone="warn"><b>Demos create real records in this tenant.</b> Running a demo writes gateway decisions, NOVA events, evidence, investigations, findings or reports into the current tenant's data store. All of it is labeled synthetic / simulated and no external system is contacted.</Notice></div>

      <Link to={`/experience/${flagship.n}`} className="group card relative mb-6 block overflow-hidden border-brand/40 p-6 transition-colors hover:border-brand md:p-8">
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-brand/10 via-transparent to-cyan/5" aria-hidden />
        <div className="relative">
          <div className="flex flex-wrap items-center gap-2"><Badge tone="brand">FLAGSHIP DEMO</Badge><span className="font-mono text-[11px] text-fg-muted">DEMO {flagship.n} · {flagship.pipeline!.length} STEPS</span></div>
          <h2 className="mt-3 flex items-center gap-3 font-display text-3xl tracking-wide text-white"><span className="text-brand">{flagship.icon}</span>{flagship.title}</h2>
          <p className="mt-2 max-w-3xl text-sm text-fg-dim">{flagship.tagline}</p>
          <ol className="mt-5 flex flex-wrap items-center gap-1.5" aria-label="Flagship pipeline stages">
            {flagship.pipeline!.map((s, i) => (
              <li key={s} className="flex items-center gap-1.5">
                <span className="rounded border border-line-strong bg-ink-850 px-2 py-1 font-mono text-[10.5px] text-fg"><span className="text-brand">{String(i + 1).padStart(2, "0")}</span> {s}</span>
                {i < flagship.pipeline!.length - 1 && <ArrowRight className="size-3 text-fg-muted" aria-hidden />}
              </li>
            ))}
          </ol>
          <div className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-brand group-hover:underline">Open flagship demo <ArrowRight className="size-4" aria-hidden /></div>
        </div>
      </Link>

      <div className="grid gap-4 md:grid-cols-2">
        {rest.map((d) => <DemoCard key={d.n} d={d} />)}
      </div>
    </div>
  );
}

function DemoCard({ d }: { d: DemoDef }) {
  return (
    <Link to={`/experience/${d.n}`} className={cx("card group flex flex-col p-5 transition-colors hover:border-cyan/50")}>
      <div className="flex items-center gap-3">
        <span className="flex size-9 items-center justify-center rounded-md border border-line-strong bg-ink-850 text-cyan">{d.icon}</span>
        <span className="font-mono text-[11px] text-fg-muted">DEMO {d.n}</span>
      </div>
      <h2 className="mt-3 text-base font-semibold text-white">{d.title}</h2>
      <p className="mt-1 flex-1 text-sm text-fg-dim">{d.tagline}</p>
      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        {d.modules.map((m) => <Badge key={m} tone="neutral">{m}</Badge>)}
        <span className="ml-auto inline-flex items-center gap-1 text-sm text-cyan group-hover:underline">Open <ArrowRight className="size-4" aria-hidden /></span>
      </div>
    </Link>
  );
}
