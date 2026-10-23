/** Intermediate contract shared by adapters, the assembler, and a future orchestrator. */

export const OBSERVED_AT = "2026-10-18T06:15:00.000Z";
export const PARSER_VERSION = "bq-subset-0.1.0";

export type Method = "deterministic" | "inferred";
export type ReviewStatus = "not_required" | "proposed" | "approved";

export interface PhysicalColumn {
  table: string;
  column: string;
}

export interface ColumnMapping {
  outputColumn: string;
  inputs: PhysicalColumn[];
  expression: string;
  transformation: "identity" | "expression";
}

export interface JoinEquality {
  left: PhysicalColumn;
  right: PhysicalColumn;
}

export interface Fragment {
  jobId: string;
  jobNamespace: string;
  jobName: string;
  extractor: string;
  operation: string;
  inputs: string[];
  outputs: string[];
  columns: ColumnMapping[];
  joins: JoinEquality[];
  transformation: string;
  confidence: number;
  method: Method;
  reviewStatus: ReviewStatus;
  policyFlags: string[];
  artefactUri: string;
  evidenceNote: string;
  project: string;
  dataset: string;
  region: string;
  runId: string;
  serviceAccount?: string;
}

export interface ExceptionItem {
  id: string;
  jobName: string;
  artefactUri: string;
  reason: string;
  hints: string[];
  recommended: string;
}

export interface KeyProposal {
  table: string;
  column: string;
  role: "primary" | "foreign";
  references?: PhysicalColumn;
  epicName: string;
  evidence: string[];
  confidence: number;
  reviewStatus: "proposed";
  certified: false;
}

export interface QualityCheck {
  id: string;
  dataset: string;
  rule: string;
  status: "pass" | "warn";
  signal: string;
}

export type ChangeSource =
  | "bigquery.job.completed"
  | "gcs.object.finalize"
  | "composer.dag.updated"
  | "datafusion.pipeline.updated"
  | "dataproc.job.completed"
  | "fhir.structuremap.updated";

export interface ChangeEvent {
  id: string;
  source: ChangeSource;
  project: string;
  resource: string;
  detail: string;
}

export interface OrchestratorPlan {
  eventId: string;
  adapters: string[];
  parsers: string[];
  gemini: false;
  note: string;
}

export interface GraphNode {
  id: string;
  title: string;
  subtitle: string;
  kind: "external" | "object" | "table" | "job" | "exception" | "sink";
  urn?: string;
}

export interface GraphColumn {
  id: string;
  title: string;
  nodes: GraphNode[];
}

export interface GraphEdge {
  from: string;
  to: string;
  label: string;
  published: boolean;
}

export interface OpenLineageEvent {
  eventType: "COMPLETE";
  eventTime: string;
  run: { runId: string; facets: Record<string, unknown> };
  job: { namespace: string; name: string; facets: Record<string, unknown> };
  inputs: OpenLineageDataset[];
  outputs: OpenLineageDataset[];
  producer: string;
  schemaURL: string;
}

export interface OpenLineageDataset {
  namespace: string;
  name: string;
  facets: Record<string, unknown>;
}

export interface IntermediateObject {
  category: Record<"identity" | "evidence" | "execution" | "lineage" | "governance", Record<string, string>>;
}

export interface Check {
  name: string;
  pass: boolean;
  detail: string;
}

export interface EstateRun {
  fragments: Fragment[];
  quarantined: ExceptionItem[];
  keys: KeyProposal[];
  quality: QualityCheck[];
  events: OpenLineageEvent[];
  plans: OrchestratorPlan[];
  columns: GraphColumn[];
  edges: GraphEdge[];
  checks: Check[];
}
