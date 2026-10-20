import { datasetOf, projectOf, splitDatasetRef, stableId } from "./identity";
import type { Fragment, IntermediateObject, OpenLineageDataset, OpenLineageEvent } from "./types";
import { OBSERVED_AT } from "./types";

const PRODUCER = "lineage-foundry://assembler/0.1.0";
const SCHEMA_URL = "https://openlineage.io/spec/1-0-5/OpenLineage.json#/$defs/RunEvent";
const COLUMN_FACET = "https://openlineage.io/spec/facets/1-0-1/ColumnLineageDatasetFacet.json#/definitions/ColumnLineageDatasetFacet";

export function dedupeFragments(fragments: Fragment[]): Fragment[] {
  const seen = new Set<string>();
  const out: Fragment[] = [];
  for (const fragment of fragments) {
    const key = stableId([
      fragment.jobId,
      fragment.inputs.join(","),
      fragment.outputs.join(","),
      fragment.columns.map((c) => `${c.outputColumn}:${c.inputs.map((i) => `${i.table}.${i.column}`).join("+")}`).join(","),
    ]);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(fragment);
  }
  return out;
}

export function gate(fragment: Fragment): string | null {
  if (fragment.method !== "deterministic") return "Inferred edges are not published.";
  if (fragment.confidence < 0.7) return "Confidence below the publish threshold.";
  if (!fragment.artefactUri || !fragment.extractor) return "Missing evidence.";
  if (!fragment.inputs.length || !fragment.outputs.length) return "Edge is missing an input or output.";
  if (fragment.reviewStatus === "proposed") return "Proposed metadata cannot publish as an authoritative edge.";
  return null;
}

export function detectCycles(fragments: Fragment[]): string[][] {
  const graph = new Map<string, string[]>();
  for (const fragment of fragments) {
    for (const input of fragment.inputs) {
      for (const output of fragment.outputs) {
        const next = graph.get(input) ?? [];
        next.push(output);
        graph.set(input, next);
      }
    }
  }
  const cycles: string[][] = [];
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const stack: string[] = [];
  const walk = (node: string) => {
    if (visiting.has(node)) {
      const at = stack.indexOf(node);
      if (at !== -1) cycles.push(stack.slice(at));
      return;
    }
    if (visited.has(node)) return;
    visiting.add(node);
    stack.push(node);
    for (const next of graph.get(node) ?? []) walk(next);
    stack.pop();
    visiting.delete(node);
    visited.add(node);
  };
  for (const node of graph.keys()) walk(node);
  return cycles;
}

export function toOpenLineage(fragment: Fragment): OpenLineageEvent {
  const outputRef = splitDatasetRef(fragment.outputs[0]);
  const fields: Record<string, unknown> = {};
  for (const column of fragment.columns) {
    fields[column.outputColumn] = {
      inputFields: column.inputs.map((input) => {
        const ref = input.table.includes("://") ? splitDatasetRef(input.table) : { namespace: "bigquery", name: input.table };
        return {
          namespace: ref.namespace,
          name: ref.name,
          field: input.column,
          transformations: [
            {
              type: column.transformation === "identity" ? "DIRECT" : "INDIRECT",
              subtype: column.transformation,
              description: column.expression,
              masking: false,
            },
          ],
        };
      }),
    };
  }
  const outputFacets: Record<string, unknown> = {};
  if (Object.keys(fields).length) {
    outputFacets.columnLineage = {
      _producer: PRODUCER,
      _schemaURL: COLUMN_FACET,
      fields,
    };
  }
  const dataset = (urn: string, facets: Record<string, unknown>): OpenLineageDataset => {
    const ref = splitDatasetRef(urn);
    return { namespace: ref.namespace, name: ref.name, facets };
  };
  return {
    eventType: "COMPLETE",
    eventTime: OBSERVED_AT,
    producer: PRODUCER,
    schemaURL: SCHEMA_URL,
    run: {
      runId: fragment.runId,
      facets: {
        processing_engine: { name: fragment.extractor, version: "sample" },
      },
    },
    job: {
      namespace: fragment.jobNamespace,
      name: fragment.jobName,
      facets: {
        jobType: { processingType: "BATCH", integration: fragment.extractor },
      },
    },
    inputs: fragment.inputs.map((urn) => dataset(urn, {})),
    outputs: fragment.outputs.map((urn, index) => dataset(urn, index === 0 ? outputFacets : {})),
  };
}

export function toIntermediate(fragment: Fragment): IntermediateObject {
  const output = fragment.outputs[0] ?? "";
  return {
    category: {
      identity: {
        entity_type: "job",
        canonical_urn: output,
        native_name: fragment.jobName,
        project: fragment.project || projectOf(output) || "",
        dataset: fragment.dataset || datasetOf(output),
        region: fragment.region,
      },
      evidence: {
        artefact_uri: fragment.artefactUri,
        extractor: fragment.extractor,
        parser_version: fragment.extractor === "composer-sql" ? "bq-subset-0.1.0" : fragment.extractor,
        extraction_time: OBSERVED_AT,
      },
      execution: {
        run_id: fragment.runId,
        job_id: fragment.jobId,
        status: "COMPLETE",
        service_account: fragment.serviceAccount ?? "not recorded on this artefact",
      },
      lineage: {
        input_urns: fragment.inputs.join(", "),
        output_urns: fragment.outputs.join(", "),
        operation: fragment.operation,
        column_mappings: String(fragment.columns.length),
        transformation: fragment.transformation,
      },
      governance: {
        confidence: fragment.confidence.toFixed(2),
        deterministic_or_inferred: fragment.method,
        review_status: fragment.reviewStatus,
        policy_flags: fragment.policyFlags.join(", ") || "none",
      },
    },
  };
}

export function publishable(fragments: Fragment[]): Fragment[] {
  return dedupeFragments(fragments).filter((fragment) => gate(fragment) === null);
}
