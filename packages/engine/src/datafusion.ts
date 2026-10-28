import { bqUrn, stableId } from "./identity";
import type { ColumnMapping, ExceptionItem, Fragment } from "./types";
import { OBSERVED_AT } from "./types";

const REGION = "us-central1";

function base(partial: Omit<Fragment, "runId" | "region" | "reviewStatus" | "method"> & { method?: Fragment["method"] }): Fragment {
  return {
    ...partial,
    method: partial.method ?? "deterministic",
    reviewStatus: "not_required",
    region: REGION,
    runId: stableId([partial.jobId, partial.artefactUri, partial.outputs.join(","), OBSERVED_AT]),
  };
}

function identityColumns(source: string, fields: string[]): ColumnMapping[] {
  return fields.map((column) => ({
    outputColumn: column,
    inputs: [{ table: source, column }],
    expression: column,
    transformation: "identity" as const,
  }));
}

function hasMacro(value: unknown): boolean {
  return typeof value === "string" && /\$\{[^}]+\}/.test(value);
}

function extractSchemaFields(schemaJson: string | undefined): string[] {
  if (!schemaJson) return [];
  try {
    const schema = JSON.parse(schemaJson);
    const fields = schema.fields ?? schema.schema?.fields ?? [];
    return fields.map((f: { name?: string }) => f.name).filter((n: unknown): n is string => typeof n === "string" && n.length > 0);
  } catch {
    return [];
  }
}

/** Parse a Data Fusion pipeline JSON export into fragments or exceptions.
 * Deterministic for supported GCS → BigQuery with concrete values.
 * Fail-closed on macros, Argument Setter, custom plugins, or incomplete config.
 */
export function parseDataFusionPipeline(
  pipelineJson: unknown,
  artefactUri: string,
  project = "clinical-prod",
): { fragments: Fragment[]; exceptions: ExceptionItem[] } {
  const fragments: Fragment[] = [];
  const exceptions: ExceptionItem[] = [];

  if (!pipelineJson || typeof pipelineJson !== "object") {
    exceptions.push({
      id: stableId(["bad-json", artefactUri]),
      jobName: "unknown",
      artefactUri,
      reason: "Pipeline JSON is not an object.",
      hints: [],
      recommended: "Export the pipeline from Cloud Data Fusion Studio.",
    });
    return { fragments, exceptions };
  }

  const root = pipelineJson as Record<string, unknown>;
  const name = (root.name as string) ?? "unnamed";
  const config = (root.config ?? {}) as Record<string, unknown>;
  const stages = (config.stages ?? []) as Array<Record<string, unknown>>;

  if (!stages.length) {
    exceptions.push({
      id: stableId(["no-stages", name]),
      jobName: name,
      artefactUri,
      reason: "No stages in pipeline config.",
      hints: [],
      recommended: "Pipeline must contain source and sink stages.",
    });
    return { fragments, exceptions };
  }

  let sourceStage: Record<string, unknown> | undefined;
  let sinkStage: Record<string, unknown> | undefined;
  const macrosFound: string[] = [];

  for (const stage of stages) {
    const plugin = (stage.plugin ?? {}) as Record<string, unknown>;
    const pluginName = (plugin.name as string) ?? "";
    const pluginType = (plugin.type as string) ?? "";
    const props = (plugin.properties ?? {}) as Record<string, unknown>;

    for (const [k, v] of Object.entries(props)) {
      if (hasMacro(v)) macrosFound.push(`${pluginName}.${k}=${String(v)}`);
    }

    if (pluginType === "batchsource" && /GCS|GoogleCloudStorage|CloudStorage/i.test(pluginName)) {
      sourceStage = stage;
    }
    if (pluginType === "batchsink" && /BigQuery/i.test(pluginName)) {
      sinkStage = stage;
    }
    if (/ArgumentSetter|GCSArgumentSetter/i.test(pluginName)) {
      exceptions.push({
        id: stableId(["arg-setter", name]),
        jobName: name,
        artefactUri,
        reason: "Cloud Storage Argument Setter supplies runtime parameters from a GCS JSON file. Static export does not resolve them.",
        hints: [String(props.url ?? props.path ?? "")],
        recommended: "Export a concrete pipeline run configuration or treat as exception. Do not invent edges.",
      });
    }
  }

  if (macrosFound.length) {
    exceptions.push({
      id: stableId(["macros", name]),
      jobName: name,
      artefactUri,
      reason: "Unresolved macros in plugin properties. Fail closed.",
      hints: macrosFound,
      recommended: "Resolve macros at export time or quarantine. Logs are only a hint.",
    });
  }

  if (!sourceStage || !sinkStage) {
    exceptions.push({
      id: stableId(["unsupported", name]),
      jobName: name,
      artefactUri,
      reason: "No supported GCS source + BigQuery sink pair found.",
      hints: stages.map((s) => String(((s.plugin as Record<string, unknown>)?.name) ?? "")),
      recommended: "Add support by plugin name when the concrete source/sink is known. Custom plugins stay exceptions.",
    });
    return { fragments, exceptions };
  }

  const sourceProps = ((sourceStage.plugin as Record<string, unknown>)?.properties ?? {}) as Record<string, unknown>;
  const sinkProps = ((sinkStage.plugin as Record<string, unknown>)?.properties ?? {}) as Record<string, unknown>;

  const gcsPath = String(sourceProps.path ?? "");
  const dataset = String(sinkProps.dataset ?? "");
  const table = String(sinkProps.table ?? "");
  const schemaStr = String(sinkProps.schema ?? sourceProps.schema ?? "");

  if (!gcsPath.startsWith("gs://") || hasMacro(gcsPath) || !dataset || !table || hasMacro(dataset) || hasMacro(table)) {
    exceptions.push({
      id: stableId(["incomplete", name]),
      jobName: name,
      artefactUri,
      reason: "Source path or sink table/dataset is missing, macro, or not concrete.",
      hints: [gcsPath, `${dataset}.${table}`],
      recommended: "Require explicit schema mapping and concrete URNs.",
    });
    return { fragments, exceptions };
  }

  const fields = extractSchemaFields(schemaStr);
  const inputUrn = gcsPath.replace(/^gs:\/\//, "gcs://");
  const outputUrn = bqUrn(`${project}.${dataset}.${table}`);

  fragments.push(
    base({
      jobId: `fusion-${name}`,
      jobNamespace: `datafusion://${project}`,
      jobName: name,
      extractor: "datafusion",
      operation: "LOAD",
      inputs: [inputUrn],
      outputs: [outputUrn],
      columns: fields.length ? identityColumns(inputUrn, fields) : [],
      joins: [],
      transformation: "Data Fusion GCS source to BigQuery sink. Supported plugins, explicit schema mapping.",
      confidence: fields.length ? 0.95 : 0.8,
      policyFlags: fields.length ? [] : ["column_lineage_incomplete"],
      artefactUri,
      evidenceNote: "Pipeline JSON export. Schema fields used for identity columns. No custom plugin.",
      project,
      dataset,
      serviceAccount: `sa-datafusion@${project}.iam.gserviceaccount.com`,
    }),
  );

  return { fragments, exceptions };
}
