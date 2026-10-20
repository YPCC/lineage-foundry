import { useEffect, useMemo, useState } from "react";
import { Activity, Bot, Check, FileJson, FolderTree, GitBranch, KeyRound, Layers, Play, ShieldCheck } from "lucide-react";
import type { AgentScenario, Estate, Fragment, Intermediate, McpTool, ScriptResult, WorkbenchPayload } from "./types";

type Section = "assess" | "pipeline" | "graph" | "columns" | "gates" | "events" | "agents" | "repo" | "sql";

const NAV: { id: Section; label: string; icon: typeof ShieldCheck }[] = [
  { id: "assess", label: "Assessment", icon: ShieldCheck },
  { id: "pipeline", label: "Sample estate", icon: Layers },
  { id: "graph", label: "Graph", icon: GitBranch },
  { id: "columns", label: "Columns and keys", icon: KeyRound },
  { id: "gates", label: "Gates", icon: Activity },
  { id: "events", label: "OpenLineage", icon: FileJson },
  { id: "agents", label: "Agents", icon: Bot },
  { id: "repo", label: "Repository", icon: FolderTree },
  { id: "sql", label: "Try SQL", icon: Play },
];

const REPO = [
  { path: "contracts/", status: "Running", note: "JSON Schema and the gateway OpenAPI. Services share this, not a private database." },
  { path: "packages/engine", status: "Running", note: "URNs, the SQL subset, sample adapters, assembler, and gates." },
  { path: "services/gateway", status: "Running", note: "The only API this page calls." },
  { path: "services/parser-sql", status: "Next", note: "Python SQLGlot, then Java ZetaSQL. Same response as POST /api/parse." },
  { path: "services/adapter-*", status: "Next", note: "Split out when a reader needs its own service account." },
  { path: "services/quality", status: "Contract", note: "Live scans later. These checks are fixtures." },
  { path: "agents/mcp-server", status: "Running", note: "tools/list and tools/call. The model tool does not call a model." },
  { path: "apps/workbench", status: "Running", note: "This interface. It does not import the parser." },
  { path: "apps/observability", status: "Next", note: "Reserved. No screens until the dashboard design arrives." },
];

const PARSERS = [
  { name: "SQLGlot", role: "Default SQL parser", note: "sqlglot.lineage, dialect bigquery. Best maintained open-source column lineage. DataHub retired its fork once mainline caught up. Procedural GoogleSQL falls through to a Command node and silently emits nothing. Treat that as failure." },
  { name: "ZetaSQL", role: "Authority for GoogleSQL scripts", note: "The parser BigQuery itself uses. Reach for it when SQLGlot returns Command, or to split a procedure into static statements before quarantining the rest. Official APIs are C++ and Java." },
  { name: "JOBS_BY_PROJECT", role: "Evidence, not a parser", note: "Query text, destination, referenced tables, service account. Retained about 180 days. Enable Data Access audit logs and a locked logging bucket if you need longer history. You cannot reconstruct what aged out." },
  { name: "Dataplex Data Lineage API", role: "Adapter zero", note: "Native lineage for BigQuery, including column level with limits, plus Dataflow, Composer, Dataproc, and Data Fusion plugins that touch BigQuery. Also the OpenLineage consumer. Import it." },
  { name: "OpenLineage Spark and Airflow", role: "Use when you own the runtime", note: "Dataproc and Composer can emit events. Custom PythonOperator, dynamic paths, and notebooks still need static parsers. Do not execute submitted code to discover lineage." },
  { name: "Data Fusion JSON", role: "Known pipeline manifest", note: "GCS, BigQuery, and the other supported plugins are deterministic from the export. Custom plugins and unresolved macros are exceptions. Knowledge Catalog only draws Fusion lineage when a BigQuery entity is connected." },
];

export function Foundry({ payload }: { payload: WorkbenchPayload }) {
  const run = payload.estate;
  const scenarios = payload.scenarios;
  const [section, setSection] = useState<Section>("assess");
  const [nodeId, setNodeId] = useState("mart-encounter");
  const [jobId, setJobId] = useState("composer-encounter");
  const [eventIndex, setEventIndex] = useState(0);
  const [planId, setPlanId] = useState(run.plans[0]?.eventId ?? "");
  const [scenarioId, setScenarioId] = useState("column");
  const [sql, setSql] = useState(payload.presets[0]?.sql ?? "");
  const [script, setScript] = useState<ScriptResult | null>(null);
  const passed = run.checks.filter((c) => c.pass).length;
  useEffect(() => {
    const handle = setTimeout(() => {
      void fetch("/api/parse", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sql }),
      })
        .then(async (response) => {
          if (!response.ok) throw new Error(await response.text());
          return response.json() as Promise<ScriptResult>;
        })
        .then(setScript)
        .catch(() => setScript(null));
    }, 200);
    return () => clearTimeout(handle);
  }, [sql]);

  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="bg-navy text-navy-fg">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="font-mono text-xs tracking-widest uppercase">Epic Clarity on BigQuery</p>
            <h1 className="text-2xl font-medium tracking-tight">Lineage Foundry</h1>
          </div>
          <p className="max-w-md text-sm">Deterministic sample of one Clarity night. Synthetic names only. No patient rows leave the browser.</p>
        </div>
      </header>
      <nav aria-label="Sections" className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-2">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => setSection(item.id)}
                className={`flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm ${active ? "border-navy font-medium text-ink" : "border-transparent text-muted"}`}
              >
                <Icon className="size-4" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>
      </nav>
      <main className="mx-auto max-w-6xl px-4 py-5">
        {section === "assess" && <Assessment passed={passed} total={run.checks.length} checks={run.checks} onAgents={() => setSection("agents")} />}
        {section === "pipeline" && <Pipeline fragments={run.fragments} quarantined={run.quarantined} />}
        {section === "graph" && <Graph run={run} nodeId={nodeId} onSelect={setNodeId} jobNode={payload.jobNode} urnNode={payload.urnNode} intermediates={payload.intermediates} />}
        {section === "columns" && <Columns run={run} jobId={jobId} onJob={setJobId} />}
        {section === "gates" && <Gates run={run} />}
        {section === "events" && <Events events={run.events} index={eventIndex} onIndex={setEventIndex} />}
        {section === "agents" && <Agents scenarios={scenarios} tools={payload.tools} scenarioId={scenarioId} onScenario={setScenarioId} />}
        {section === "repo" && <Repo run={run} planId={planId} onPlan={setPlanId} />}
        {section === "sql" && <SqlLab sql={sql} setSql={setSql} script={script} presets={payload.presets} />}
      </main>
    </div>
  );
}

function Assessment({ passed, total, checks, onAgents }: { passed: number; total: number; checks: { name: string; pass: boolean; detail: string }[]; onAgents: () => void }) {
  return (
    <div className="flex flex-col gap-5">
      <section className="rounded-lg bg-navy px-4 py-5 text-navy-fg">
        <p className="font-mono text-xs tracking-widest uppercase">Feasibility</p>
        <h2 className="mt-1 text-2xl font-medium tracking-tight">Yes. Build this.</h2>
        <p className="mt-2 max-w-3xl text-sm">
          The layered, deterministic-first design is the right one for a retrospective Clarity estate that was not written for lineage. It is not feasible as one parser that reads every script. It is feasible as evidence in, a known parser, fail closed, stitch, then a sink you can swap.
        </p>
        <button type="button" onClick={onAgents} className="mt-4 min-h-11 rounded-md bg-navy-fg px-3 text-sm font-medium text-navy">
          See how agents are allowed to use it
        </button>
      </section>
      <section>
        <h2 className="text-lg font-medium">Four corrections</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {CORRECTIONS.map((item) => (
            <article key={item.n} className="rounded-lg border border-line bg-surface p-4">
              <p className="font-mono text-xs text-muted">{item.n}</p>
              <h3 className="mt-1 font-medium">{item.title}</h3>
              <p className="mt-1 text-sm text-muted">{item.body}</p>
            </article>
          ))}
        </div>
      </section>
      <section>
        <h2 className="text-lg font-medium">Parsers to call by name</h2>
        <div className="mt-3 flex flex-col gap-3">
          {PARSERS.map((parser) => (
            <article key={parser.name} className="rounded-lg border border-line bg-surface p-4">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
                <h3 className="font-medium">{parser.name}</h3>
                <p className="font-mono text-xs text-muted">{parser.role}</p>
              </div>
              <p className="mt-1 text-sm text-muted">{parser.note}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="rounded-lg border border-line bg-surface p-4">
        <h2 className="text-lg font-medium">What this sample proved</h2>
        <p className="mt-1 text-sm text-muted">
          {passed} of {total} checks passed on the synthetic estate. SQLGlot is the production parser behind the same contract. This subset is what is actually running.
        </p>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {checks.map((check) => (
            <li key={check.name} className="flex gap-2 text-sm">
              <Check className={`mt-0.5 size-4 shrink-0 ${check.pass ? "text-navy" : "text-signal"}`} aria-hidden="true" />
              <span>
                <span className="font-medium">{check.name}.</span> <span className="text-muted">{check.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

const CORRECTIONS = [
  { n: "01", title: "Native lineage is adapter zero", body: "Enable the Data Lineage API and import what BigQuery, Dataflow, Composer, Dataproc, and supported Data Fusion plugins already emit. Your code fills gaps: procedures, custom Spark, custom plugins, GCS manifests, and column logic native lineage drops." },
  { n: "02", title: "A silent empty parse is a failure", body: "SQLGlot on DECLARE, BEGIN, temp tables, or EXECUTE IMMEDIATE often returns a Command and zero edges. That must be quarantined. Do not publish an empty success. The same rule covers ambiguous SELECT * and unqualified table names." },
  { n: "03", title: "Collibra is a sink. The queue is not Apigee", body: "The CLI harvester reached end of life on 31 July 2026. Use technical lineage via Edge. OpenLineage can be harvested from cloud storage. Apigee does mTLS, OAuth, quota, and schema checks. Pub/Sub holds idempotent replay so a Collibra outage does not force re-extraction." },
  { n: "04", title: "Gemini never sees a patient row", body: "Send routine text, catalog columns, and statistics. Do not send query results, and do not execute Spark or Python to discover lineage. Inferred keys and model edges stay proposed until a steward approves them. None are certified in this sample." },
];

function Pipeline({ fragments, quarantined }: { fragments: Fragment[]; quarantined: EstateQuarantine }) {
  return (
    <div className="flex flex-col gap-4">
      <section>
        <h2 className="text-lg font-medium">One night, three landing patterns</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          PAT_ENC and CLARITY_DEP move through Data Fusion. HSP_ACCOUNT is a BigQuery load from the same bucket pattern. Composer builds encounter_fact, including a CASE. Dataproc writes account_summary in another project. The stored procedure that concatenates SQL is stopped before it can publish.
        </p>
      </section>
      <ol className="flex flex-col gap-3">
        {fragments.map((fragment, index) => (
          <li key={fragment.jobId} className="rounded-lg border border-line bg-surface p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-medium">
                <span className="font-mono text-xs text-muted">{String(index + 1).padStart(2, "0")}</span> {fragment.jobName}
              </h3>
              <p className="font-mono text-xs text-muted">{fragment.extractor} · {fragment.confidence.toFixed(2)}</p>
            </div>
            <p className="mt-2 text-sm">{fragment.transformation}</p>
            <p className="mt-2 break-all font-mono text-xs text-muted">{fragment.inputs.join("  →  ")} → {fragment.outputs.join(", ")}</p>
            {fragment.policyFlags.length > 0 && <p className="mt-2 text-sm text-signal">Flags: {fragment.policyFlags.join(", ")}</p>}
          </li>
        ))}
        {quarantined.map((item) => (
          <li key={item.id} className="rounded-lg border border-signal bg-signal-bg p-4">
            <h3 className="font-medium">Quarantine · {item.jobName}</h3>
            <p className="mt-2 text-sm">{item.reason}</p>
            <p className="mt-2 text-sm">{item.recommended}</p>
            {item.hints.length > 0 && <p className="mt-2 break-all font-mono text-xs">Hints, not edges: {item.hints.join(", ")}</p>}
          </li>
        ))}
      </ol>
    </div>
  );
}

type EstateQuarantine = Estate["quarantined"];

function Graph({ run, nodeId, onSelect, jobNode, urnNode, intermediates }: { run: Estate; nodeId: string; onSelect: (id: string) => void; jobNode: Record<string, string>; urnNode: Record<string, string>; intermediates: Record<string, Intermediate> }) {
  const layout = useMemo(() => layoutGraph(run), [run]);
  const node = run.columns.flatMap((c) => c.nodes).find((n) => n.id === nodeId);
  const related = run.fragments.filter((f) => jobNode[f.jobId] === nodeId || f.outputs.some((u) => urnNode[u] === nodeId) || f.inputs.some((u) => urnNode[u] === nodeId));
  const quarantine = nodeId === "job-proc" ? run.quarantined.filter((q) => q.jobName.includes("rebuild_slice")) : [];

  return (
    <div className="flex flex-col gap-4">
      <section>
        <h2 className="text-lg font-medium">Stitched graph</h2>
        <p className="mt-1 text-sm text-muted">Solid lines were published. Dashed lines are hints from the quarantined procedure. Collibra has no asset ids yet. It receives the OpenLineage events.</p>
      </section>
      <div className="hidden overflow-x-auto rounded-lg border border-line bg-surface p-3 lg:block">
        <div className="relative" style={{ width: layout.width, height: layout.height }}>
          <svg width={layout.width} height={layout.height} className="absolute inset-0">
            {run.edges.map((edge) => {
              const a = layout.pos.get(edge.from);
              const b = layout.pos.get(edge.to);
              if (!a || !b) return null;
              const x1 = a.x + a.w;
              const y1 = a.y + a.h / 2;
              const x2 = b.x;
              const y2 = b.y + b.h / 2;
              const mid = (x1 + x2) / 2;
              return (
                <path
                  key={`${edge.from}-${edge.to}-${edge.published}`}
                  d={`M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`}
                  fill="none"
                  stroke={edge.published ? "var(--color-navy)" : "var(--color-signal)"}
                  strokeWidth="1.5"
                  strokeDasharray={edge.published ? undefined : "4 3"}
                />
              );
            })}
          </svg>
          {run.columns.map((column) =>
            column.nodes.map((item) => {
              const box = layout.pos.get(item.id);
              if (!box) return null;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect(item.id)}
                  aria-pressed={item.id === nodeId}
                  style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
                  className={`absolute overflow-hidden rounded-md border px-2 py-1.5 text-left ${nodeClass(item.kind, item.id === nodeId)}`}
                >
                  <span className="block truncate text-xs font-medium">{item.title}</span>
                  <span className={`block truncate text-xs ${item.kind === "sink" ? "text-navy-fg" : "text-muted"}`}>{item.subtitle}</span>
                </button>
              );
            }),
          )}
        </div>
      </div>
      <div className="flex flex-col gap-3 lg:hidden">
        {run.columns.map((column) => (
          <section key={column.id}>
            <h3 className="font-mono text-xs tracking-widest uppercase text-muted">{column.title}</h3>
            <div className="mt-2 grid gap-2">
              {column.nodes.map((item) => (
                <button key={item.id} type="button" onClick={() => onSelect(item.id)} aria-pressed={item.id === nodeId} className={`min-h-11 rounded-md border px-3 py-2 text-left ${nodeClass(item.kind, item.id === nodeId)}`}>
                  <span className="block text-sm font-medium">{item.title}</span>
                  <span className={`block text-xs ${item.kind === "sink" ? "text-navy-fg" : "text-muted"}`}>{item.subtitle}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      {node && (
        <section className="rounded-lg border border-line bg-surface p-4">
          <h3 className="font-medium">{node.title}</h3>
          <p className="break-all font-mono text-xs text-muted">{node.urn ?? node.subtitle}</p>
          {quarantine.map((item) => (
            <div key={item.id} className="mt-3 rounded-md bg-signal-bg p-3 text-sm">
              <p>{item.reason}</p>
              <p className="mt-2">{item.recommended}</p>
            </div>
          ))}
          {node.kind === "sink" && <p className="mt-3 text-sm text-muted">Eight complete events are ready. The procedure is not among them. Mapping these URNs onto Collibra system names is a sink decision, deliberately not done here.</p>}
          {related.map((fragment) => {
            const object = intermediates[fragment.jobId];
            if (!object) return null;
            return (
              <div key={fragment.jobId} className="mt-4 border-t border-line pt-3">
                <h4 className="text-sm font-medium">{fragment.jobName}</h4>
                <p className="text-sm text-muted">{fragment.evidenceNote}</p>
                <div className="mt-3 grid gap-4 md:grid-cols-2">
                  {Object.entries(object.category).map(([group, fields]) => (
                    <div key={group}>
                      <p className="font-mono text-xs uppercase text-muted">{group}</p>
                      {Object.entries(fields).map(([key, value]) => (
                        <div key={key} className="mt-1 grid grid-cols-1 gap-0.5 sm:grid-cols-[8.5rem_1fr]">
                          <p className="font-mono text-xs text-muted">{key}</p>
                          <p className="break-words text-sm">{value}</p>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}

function nodeClass(kind: string, selected: boolean): string {
  const ring = selected ? "ring-2 ring-navy" : "";
  if (kind === "exception") return `border-signal bg-signal-bg text-ink ${ring}`;
  if (kind === "sink") return `border-navy bg-navy text-navy-fg ${ring}`;
  if (kind === "job") return `border-line bg-paper text-ink ${ring}`;
  return `border-line bg-surface text-ink ${ring}`;
}

function layoutGraph(run: Estate) {
  const colW = 136;
  const rowH = 74;
  const pos = new Map<string, { x: number; y: number; w: number; h: number }>();
  run.columns.forEach((column, ci) => {
    column.nodes.forEach((node, ri) => {
      pos.set(node.id, { x: ci * colW + 6, y: ri * rowH + 6, w: 124, h: 62 });
    });
  });
  const rows = Math.max(...run.columns.map((c) => c.nodes.length));
  return { pos, width: run.columns.length * colW, height: rows * rowH + 8 };
}

function Columns({ run, jobId, onJob }: { run: Estate; jobId: string; onJob: (id: string) => void }) {
  const jobs = run.fragments.filter((f) => f.columns.length);
  const job = jobs.find((f) => f.jobId === jobId) ?? jobs[0];
  return (
    <div className="flex flex-col gap-5">
      <section>
        <h2 className="text-lg font-medium">Column lineage</h2>
        <p className="mt-1 text-sm text-muted">Resolved through CTEs to physical columns. A CASE is an expression edge, not a guess.</p>
        <div className="mt-3 flex gap-2 overflow-x-auto">
          {jobs.map((fragment) => (
            <button key={fragment.jobId} type="button" onClick={() => onJob(fragment.jobId)} aria-pressed={fragment.jobId === job?.jobId} className={`min-h-11 shrink-0 rounded-md border px-3 text-sm ${fragment.jobId === job?.jobId ? "border-navy bg-navy text-navy-fg" : "border-line bg-surface"}`}>
              {fragment.extractor}
            </button>
          ))}
        </div>
        {job && (
          <ul className="mt-3 flex flex-col gap-2">
            {job.columns.map((column) => (
              <li key={column.outputColumn} className="rounded-lg border border-line bg-surface p-3">
                <p className="font-medium">{column.outputColumn}</p>
                <p className="break-all font-mono text-xs text-muted">{column.inputs.map((input) => `${input.table}.${input.column}`).join(", ") || "no source column"}</p>
                <p className="mt-1 text-sm text-muted">{column.transformation}: {column.expression}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h2 className="text-lg font-medium">Proposed keys</h2>
        <p className="mt-1 text-sm text-muted">Dictionary, profiles, and parsed joins. Every row is proposed. Nothing is certified, and none of these are written as lineage edges.</p>
        <ul className="mt-3 flex flex-col gap-2">
          {run.keys.map((key) => (
            <li key={`${key.table}.${key.column}.${key.role}`} className="rounded-lg border border-line bg-surface p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-medium">{key.column} <span className="font-normal text-muted">on {key.table.split(".").slice(1).join(".")}</span></p>
                <p className="font-mono text-xs text-signal">{key.role} · proposed · {key.confidence.toFixed(2)}</p>
              </div>
              {key.references && <p className="mt-1 break-all font-mono text-xs text-muted">references {key.references.table}.{key.references.column}</p>}
              <ul className="mt-2 flex flex-col gap-1">
                {key.evidence.map((item) => (
                  <li key={item} className="text-sm text-muted">{item}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Gates({ run }: { run: Estate }) {
  const ratio = run.quarantined.length / (run.quarantined.length + run.fragments.length);
  const tiles = [
    { label: "Published fragments", value: String(run.fragments.length) },
    { label: "Quarantined", value: String(run.quarantined.length) },
    { label: "Fallback ratio", value: `${Math.round(ratio * 100)}%` },
    { label: "Keys certified", value: "0" },
  ];
  return (
    <div className="flex flex-col gap-5">
      <section>
        <h2 className="text-lg font-medium">Gates and observability</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">Same run as the graph. Quality numbers for orphans are illustrative profiles, not a live BigQuery scan. The publish gate itself is real: inferred and low-confidence edges do not leave the assembler.</p>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          {tiles.map((tile) => (
            <div key={tile.label} className="rounded-lg border border-line bg-surface p-3">
              <p className="font-mono text-xs text-muted">{tile.label}</p>
              <p className="mt-1 text-2xl font-medium">{tile.value}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="rounded-lg border border-line bg-surface p-4">
        <h3 className="font-medium">Extractor mix</h3>
        <ul className="mt-3 flex flex-col gap-2">
          {countBy(run.fragments.map((f) => f.extractor)).map((row) => (
            <li key={row.name} className="grid grid-cols-[8rem_1fr_2rem] items-center gap-2 text-sm">
              <span className="truncate">{row.name}</span>
              <span className="h-2 rounded-full bg-line">
                <span className="block h-2 rounded-full bg-navy" style={{ width: `${(row.count / run.fragments.length) * 100}%` }} />
              </span>
              <span className="text-right font-mono text-xs">{row.count}</span>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h3 className="font-medium">Acceptance checks for this estate</h3>
        <ul className="mt-3 flex flex-col gap-2">
          {run.quality.map((check) => (
            <li key={check.id} className={`rounded-lg border p-3 ${check.status === "warn" ? "border-signal bg-signal-bg" : "border-line bg-surface"}`}>
              <p className="font-medium">{check.rule}</p>
              <p className="text-sm text-muted">{check.dataset}</p>
              <p className="mt-1 text-sm">{check.signal}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function countBy(names: string[]): { name: string; count: number }[] {
  const map = new Map<string, number>();
  for (const name of names) map.set(name, (map.get(name) ?? 0) + 1);
  return [...map.entries()].map(([name, count]) => ({ name, count }));
}

function Agents({ scenarios, tools, scenarioId, onScenario }: { scenarios: AgentScenario[]; tools: McpTool[]; scenarioId: string; onScenario: (id: string) => void }) {
  const scenario = scenarios.find((item) => item.id === scenarioId) ?? scenarios[0];
  return (
    <div className="flex flex-col gap-5">
      <section>
        <h2 className="text-lg font-medium">Agents call the parsers. They do not replace them.</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          The MCP server is the deterministic system. An agent is a client of that server. Python SQLGlot, Java ZetaSQL, and a Rust parser are interchangeable behind the same tool. The model is the last tool, and only after a parser returns an exception. This sample never calls one.
        </p>
      </section>
      <ul className="flex flex-col gap-2">
        {tools.map((tool) => (
          <li key={tool.name} className="grid gap-1 rounded-lg border border-line bg-surface p-3 sm:grid-cols-[11rem_7rem_1fr] sm:items-start">
            <p className="font-mono text-xs">{tool.name}</p>
            <p className={`font-mono text-xs ${tool.kind === "model" ? "text-signal" : "text-muted"}`}>{tool.kind}</p>
            <p className="text-sm">{tool.description} <span className="text-muted">{tool.binds}.</span></p>
          </li>
        ))}
      </ul>
      <div className="flex gap-2 overflow-x-auto">
        {scenarios.map((item) => (
          <button key={item.id} type="button" onClick={() => onScenario(item.id)} aria-pressed={item.id === scenario?.id} className={`min-h-11 shrink-0 rounded-md border px-3 text-left text-sm ${item.id === scenario?.id ? "border-navy bg-navy text-navy-fg" : "border-line bg-surface"}`}>
            {item.label}
          </button>
        ))}
      </div>
      {scenario && (
        <section className="rounded-lg border border-line bg-surface p-4">
          <h3 className="font-medium">{scenario.ask}</h3>
          <ol className="mt-3 flex flex-col gap-3">
            {scenario.steps.map((step, index) => (
              <li key={`${step.title}-${index}`} className={`rounded-md border p-3 ${step.model ? "border-signal bg-signal-bg" : "border-line bg-paper"}`}>
                <p className="font-mono text-xs text-muted">{String(index + 1).padStart(2, "0")} · {step.actor}{step.tool ? ` · ${step.tool}` : ""}{step.model ? " · model slot" : ""}</p>
                <p className="mt-1 text-sm font-medium">{step.title}</p>
                <p className="mt-1 text-sm text-muted">{step.detail}</p>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm">{scenario.answer}</p>
        </section>
      )}
    </div>
  );
}

function Events({ events, index, onIndex }: { events: Estate["events"][number][]; index: number; onIndex: (n: number) => void }) {
  const event = events[index] ?? events[0];
  return (
    <div className="flex flex-col gap-4">
      <section>
        <h2 className="text-lg font-medium">OpenLineage complete events</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">Spec 1.0 run events. Dataplex can ingest this shape. A Collibra Edge OpenLineage capability can harvest the same files from cloud storage. Run ids are hashes of the evidence, so a retry dedupes.</p>
      </section>
      <div className="flex gap-2 overflow-x-auto">
        {events.map((item, i) => (
          <button key={item.run.runId} type="button" onClick={() => onIndex(i)} aria-pressed={i === index} className={`min-h-11 shrink-0 rounded-md border px-3 text-left text-sm ${i === index ? "border-navy bg-navy text-navy-fg" : "border-line bg-surface"}`}>
            {item.job.name}
          </button>
        ))}
      </div>
      {event && <pre className="max-h-96 overflow-auto rounded-lg border border-line bg-surface p-3 font-mono text-xs break-words whitespace-pre-wrap">{JSON.stringify(event, null, 2)}</pre>}
    </div>
  );
}

function Repo({ run, planId, onPlan }: { run: Estate; planId: string; onPlan: (id: string) => void }) {
  const plan = run.plans.find((item) => item.eventId === planId) ?? run.plans[0];
  return (
    <div className="flex flex-col gap-5">
      <section>
        <h2 className="text-lg font-medium">Foundation layout</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">Running means this sample executes it. Contract means the interface is fixed and the body waits on a decision. Next means import native Google lineage before writing another parser.</p>
      </section>
      <ul className="flex flex-col gap-2">
        {REPO.map((item) => (
          <li key={item.path} className="grid gap-1 rounded-lg border border-line bg-surface p-3 sm:grid-cols-[14rem_6rem_1fr] sm:items-start">
            <p className="break-all font-mono text-xs">{item.path}</p>
            <p className={`font-mono text-xs ${item.status === "Next" ? "text-signal" : "text-muted"}`}>{item.status}</p>
            <p className="text-sm">{item.note}</p>
          </li>
        ))}
      </ul>
      <section>
        <h2 className="text-lg font-medium">Change router</h2>
        <p className="mt-1 text-sm text-muted">This is the seam a later orchestrator agent is allowed to call. It chooses adapters. It cannot mint an edge.</p>
        <div className="mt-3 flex flex-col gap-2">
          {run.plans.map((item) => (
            <button key={item.eventId} type="button" onClick={() => onPlan(item.eventId)} aria-pressed={item.eventId === plan?.eventId} className={`min-h-11 rounded-md border px-3 py-2 text-left text-sm ${item.eventId === plan?.eventId ? "border-navy bg-navy text-navy-fg" : "border-line bg-surface"}`}>
              {item.eventId}
            </button>
          ))}
        </div>
        {plan && (
          <div className="mt-3 rounded-lg border border-line bg-surface p-4 text-sm">
            <p>Adapters: {plan.adapters.join(", ")}</p>
            <p className="mt-1">Parsers: {plan.parsers.join(", ")}</p>
            <p className="mt-1">Gemini: {plan.gemini ? "on" : "off"}</p>
            <p className="mt-2 text-muted">{plan.note}</p>
          </div>
        )}
      </section>
    </div>
  );
}

function SqlLab({ sql, setSql, script, presets }: { sql: string; setSql: (value: string) => void; script: ScriptResult | null; presets: { id: string; label: string; sql: string }[] }) {
  return (
    <div className="flex flex-col gap-4">
      <section>
        <h2 className="text-lg font-medium">Try a statement</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">The gateway parses this. The page only sends the text. Do not paste production SQL that contains patient literals.</p>
        <div className="mt-3 flex gap-2 overflow-x-auto">
          {presets.map((preset) => (
            <button key={preset.id} type="button" onClick={() => setSql(preset.sql)} className="min-h-11 shrink-0 rounded-md border border-line bg-surface px-3 text-sm">
              {preset.label}
            </button>
          ))}
        </div>
        <textarea value={sql} onChange={(event) => setSql(event.target.value)} spellCheck={false} className="mt-3 min-h-56 w-full rounded-lg border border-line bg-surface p-3 font-mono text-xs" aria-label="BigQuery SQL" />
      </section>
      {(script?.exceptions ?? []).map((exception) => (
        <section key={exception.reason} className="rounded-lg border border-signal bg-signal-bg p-4">
          <h3 className="font-medium">Quarantined</h3>
          <p className="mt-1 text-sm">{exception.reason}</p>
          {exception.hints.length > 0 && <p className="mt-2 break-all font-mono text-xs">Hints: {exception.hints.join(", ")}</p>}
        </section>
      ))}
      {(script?.statements ?? []).map((statement, index) => (
        <section key={`${statement.target ?? "query"}-${index}`} className="rounded-lg border border-line bg-surface p-4">
          <h3 className="font-medium">{statement.kind.toUpperCase()} {statement.target ?? ""}</h3>
          <p className="mt-1 break-all font-mono text-xs text-muted">Inputs: {statement.query.inputs.join(", ")}</p>
          <ul className="mt-3 flex flex-col gap-2">
            {statement.query.outputs.map((column) => (
              <li key={column.name} className="text-sm">
                <span className="font-medium">{column.name}</span>
                <span className="text-muted"> ← {column.inputs.map((input) => `${input.column}`).join(", ") || "constant"} ({column.transformation})</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
