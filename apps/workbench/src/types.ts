export interface ColumnMapping {
  outputColumn: string;
  inputs: { table: string; column: string }[];
  expression: string;
  transformation: string;
}

export interface Fragment {
  jobId: string;
  jobName: string;
  extractor: string;
  inputs: string[];
  outputs: string[];
  columns: ColumnMapping[];
  transformation: string;
  confidence: number;
  policyFlags: string[];
  evidenceNote: string;
}

export interface ExceptionItem {
  id: string;
  jobName: string;
  reason: string;
  hints: string[];
  recommended: string;
}

export interface KeyProposal {
  table: string;
  column: string;
  role: string;
  references?: { table: string; column: string };
  evidence: string[];
  confidence: number;
}

export interface GraphNode {
  id: string;
  title: string;
  subtitle: string;
  kind: "external" | "object" | "table" | "job" | "exception" | "sink";
  urn?: string;
}

export interface Estate {
  fragments: Fragment[];
  quarantined: ExceptionItem[];
  keys: KeyProposal[];
  quality: { id: string; dataset: string; rule: string; status: "pass" | "warn"; signal: string }[];
  events: { schemaURL?: string; run: { runId: string }; job: { name: string }; outputs: unknown[] }[];
  plans: { eventId: string; adapters: string[]; parsers: string[]; gemini: boolean; note: string }[];
  columns: { id: string; title: string; nodes: GraphNode[] }[];
  edges: { from: string; to: string; label: string; published: boolean }[];
  checks: { name: string; pass: boolean; detail: string }[];
}

export interface AgentStep {
  actor: string;
  tool?: string;
  title: string;
  detail: string;
  model: boolean;
}

export interface AgentScenario {
  id: string;
  label: string;
  ask: string;
  outcome: string;
  steps: AgentStep[];
  answer: string;
}

export interface McpTool {
  name: string;
  kind: string;
  binds: string;
  description: string;
}

export interface Intermediate {
  category: Record<string, Record<string, string>>;
}

export interface ScriptResult {
  statements: {
    kind: string;
    target?: string;
    query: { inputs: string[]; outputs: { name: string; inputs: { column: string }[]; transformation: string }[] };
  }[];
  exceptions: { reason: string; hints: string[] }[];
}

export interface WorkbenchPayload {
  estate: Estate;
  scenarios: AgentScenario[];
  tools: McpTool[];
  urnNode: Record<string, string>;
  jobNode: Record<string, string>;
  intermediates: Record<string, Intermediate>;
  presets: { id: string; label: string; sql: string }[];
}
