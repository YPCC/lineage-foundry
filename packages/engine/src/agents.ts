import { CATALOG, ENCOUNTER_SQL, PROCEDURE_SQL } from "./fixtures";
import { parseBigQueryScript, type SchemaCatalog } from "./sql";
import type { Check, Fragment } from "./types";

/** MCP server. Agents are clients. The model is not the server. */
export const MCP_TOOLS = [
  {
    name: "parse_sql",
    kind: "parser",
    binds: "Python SQLGlot, then Java ZetaSQL if the AST is a Command",
    description: "Parse BigQuery SQL or a procedure. Returns columns or an exception id. Never a guess.",
  },
  {
    name: "parse_spark",
    kind: "parser",
    binds: "Python static scan, or the OpenLineage Spark agent",
    description: "Read static DataFrame reads and writes. Refuse exec and eval.",
  },
  {
    name: "parse_pipeline",
    kind: "parser",
    binds: "Data Fusion JSON, Composer DAG AST",
    description: "Supported plugins and operators only.",
  },
  {
    name: "query_lineage",
    kind: "graph",
    binds: "Assembled graph",
    description: "Answer from published edges. Does not re-interpret SQL.",
  },
  {
    name: "propose_exception",
    kind: "model",
    binds: "Vertex Gemini, only with an exception id",
    description: "Allowed only after a parser tool returned an exception. Sends text and catalog, never rows. Output is proposed.",
  },
  {
    name: "publish_edge",
    kind: "gate",
    binds: "Assembler gate",
    description: "Accepts a deterministic tool result. Rejects inferred edges and anything with no tool id.",
  },
] as const;

export interface AgentStep {
  actor: "agent" | "tool" | "gate";
  tool?: string;
  title: string;
  detail: string;
  model: boolean;
}

export interface AgentScenario {
  id: string;
  label: string;
  ask: string;
  outcome: "answered" | "quarantined" | "rejected";
  steps: AgentStep[];
  answer: string;
  modelCalled: boolean;
}

export function publishEdge(claim: { method: string; reviewStatus: string; toolResultId?: string }): { accepted: boolean; reason: string } {
  if (!claim.toolResultId) return { accepted: false, reason: "No parser tool result. An agent cannot invent an edge." };
  if (claim.method !== "deterministic") return { accepted: false, reason: "Inferred output stays proposed. It is not published." };
  if (claim.reviewStatus === "proposed") return { accepted: false, reason: "Proposed metadata is not authoritative." };
  return { accepted: true, reason: "Evidence is a deterministic tool result." };
}

export function agentScenarios(fragments: Fragment[], schema: SchemaCatalog = CATALOG): AgentScenario[] {
  return [columnQuestion(fragments, schema), procedureQuestion(schema), forgedQuestion()];
}

function columnQuestion(fragments: Fragment[], schema: SchemaCatalog): AgentScenario {
  const parsed = parseBigQueryScript(ENCOUNTER_SQL, schema);
  const column = parsed.statements[0]?.query.outputs.find((output) => output.name === "encounter_class");
  const fromGraph = fragments.find((fragment) => fragment.jobId === "composer-encounter")?.columns.find((item) => item.outputColumn === "encounter_class");
  const source = column?.inputs.map((input) => `${input.table}.${input.column}`).join(", ") ?? "unresolved";
  return {
    id: "column",
    label: "Column question",
    ask: "Where does encounter_fact.encounter_class come from?",
    outcome: "answered",
    modelCalled: false,
    answer: `encounter_class is an expression over ${source}. The agent is quoting parse_sql. No model was called.`,
    steps: [
      { actor: "agent", title: "Choose a parser tool", detail: "The question is about a known SQL artefact. Call parse_sql. Do not call the model.", model: false },
      {
        actor: "tool",
        tool: "parse_sql",
        title: "parse_sql",
        detail: column
          ? `CTAS parsed. encounter_class ← ${source}. Transformation ${column.transformation}. Tool result sql-encounter-class.`
          : "Parser did not resolve encounter_class.",
        model: false,
      },
      {
        actor: "tool",
        tool: "query_lineage",
        title: "query_lineage",
        detail: fromGraph ? `Published graph agrees: ${fromGraph.expression}` : "Graph has no matching published column.",
        model: false,
      },
      { actor: "agent", title: "Answer from the tool result", detail: "propose_exception was not reachable. The parser succeeded.", model: false },
    ],
  };
}

function procedureQuestion(schema: SchemaCatalog): AgentScenario {
  const parsed = parseBigQueryScript(PROCEDURE_SQL, schema);
  const reason = parsed.exceptions[0]?.reason ?? "No exception.";
  const hints = parsed.exceptions.flatMap((item) => item.hints);
  const proposal = publishEdge({ method: "inferred", reviewStatus: "proposed", toolResultId: "exception-rebuild-slice" });
  return {
    id: "procedure",
    label: "Failed procedure",
    ask: "What does rebuild_slice write?",
    outcome: "quarantined",
    modelCalled: false,
    answer: "The parser failed closed, so nothing is published. A model may be called next, with the routine text and the catalog only. Its output would still fail publish_edge until a steward approves it.",
    steps: [
      { actor: "agent", title: "Parser first", detail: "Call parse_sql on the routine. The model tool is locked.", model: false },
      {
        actor: "tool",
        tool: "parse_sql",
        title: "parse_sql",
        detail: `Exception exception-rebuild-slice. ${reason} Hints, not edges: ${hints.join(", ") || "none"}.`,
        model: false,
      },
      {
        actor: "tool",
        tool: "propose_exception",
        title: "propose_exception is now unlocked",
        detail: "This sample does not call a model. The slot would send the routine body and column names, never row values, and would return method inferred.",
        model: true,
      },
      { actor: "gate", tool: "publish_edge", title: "publish_edge rejects the slot", detail: proposal.reason, model: false },
    ],
  };
}

function forgedQuestion(): AgentScenario {
  const decision = publishEdge({ method: "deterministic", reviewStatus: "not_required" });
  return {
    id: "forged",
    label: "Forged edge",
    ask: "An agent asserts pat_enc.pat_id feeds encounter_fact.pat_id with no tool call.",
    outcome: "rejected",
    modelCalled: false,
    answer: "Rejected. A fluent answer is not evidence. The same sentence is acceptable only when parse_sql or query_lineage returned it.",
    steps: [
      { actor: "agent", title: "Skip the tools", detail: "The agent writes an edge from memory. That is the failure mode deterministic-first exists to stop.", model: false },
      { actor: "gate", tool: "publish_edge", title: "publish_edge", detail: decision.reason, model: false },
    ],
  };
}

export function agentChecks(fragments: Fragment[]): Check[] {
  const scenarios = agentScenarios(fragments);
  const column = scenarios.find((item) => item.id === "column");
  const procedure = scenarios.find((item) => item.id === "procedure");
  const forged = scenarios.find((item) => item.id === "forged");
  const modelTools = column?.steps.filter((step) => step.tool === "propose_exception") ?? [];
  return [
    {
      name: "Column question never unlocks the model",
      pass: modelTools.length === 0 && column?.modelCalled === false && (column?.answer.includes("enc_type_c") ?? false),
      detail: column?.answer ?? "missing",
    },
    {
      name: "Procedure unlocks the model only after an exception",
      pass: (procedure?.steps.some((step) => step.tool === "parse_sql") ?? false) && (procedure?.steps.some((step) => step.tool === "propose_exception" && step.model) ?? false) && procedure?.modelCalled === false,
      detail: "Slot unlocked, model not called, edge not published",
    },
    {
      name: "An edge with no tool id is rejected",
      pass: forged?.outcome === "rejected" && publishEdge({ method: "deterministic", reviewStatus: "not_required" }).accepted === false,
      detail: publishEdge({ method: "deterministic", reviewStatus: "not_required" }).reason,
    },
  ];
}
