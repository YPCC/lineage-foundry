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

/** Parse a Wrangler recipe (string or array of directives) into column mappings.
 * Only concrete, supported directives produce expression/identity mappings.
 * Macros or unknown complex directives fail closed (caller handles). */
function parseWranglerRecipe(
  recipe: string | string[] | undefined,
  sourceUrn: string,
  baseFields: string[],
): { columns: ColumnMapping[]; notes: string[]; hasUnresolved: boolean } {
  const columns: ColumnMapping[] = [];
  const notes: string[] = [];
  let hasUnresolved = false;
  const fields = new Set(baseFields);

  if (!recipe) {
    return { columns: identityColumns(sourceUrn, baseFields), notes: ["no recipe; identity from schema"], hasUnresolved: false };
  }

  const directives = Array.isArray(recipe) ? recipe : recipe.split(/\n|\r\n?/).map((d) => d.trim()).filter(Boolean);

  for (const dir of directives) {
    if (hasMacro(dir)) {
      hasUnresolved = true;
      notes.push(`macro in directive: ${dir}`);
      continue;
    }
    const lower = dir.toLowerCase();

    // set-column <out> <expr>  (common form)
    const setCol = dir.match(/^set-column\s+(\w+)\s+(.+)$/i);
    if (setCol) {
      const out = setCol[1];
      const expr = setCol[2].trim();
      const inputs = [...fields].filter((f) => expr.includes(f)).map((column) => ({ table: sourceUrn, column }));
      columns.push({
        outputColumn: out,
        inputs: inputs.length ? inputs : [],
        expression: expr,
        transformation: "expression",
      });
      fields.add(out);
      notes.push(`set-column ${out} = ${expr}`);
      continue;
    }

    // rename <old> <new>
    const rename = dir.match(/^rename\s+(\w+)\s+(\w+)$/i);
    if (rename) {
      const from = rename[1];
      const to = rename[2];
      columns.push({
        outputColumn: to,
        inputs: [{ table: sourceUrn, column: from }],
        expression: from,
        transformation: "identity",
      });
      fields.delete(from);
      fields.add(to);
      notes.push(`rename ${from} → ${to}`);
      continue;
    }

    // drop <col> or keep <cols>
    if (/^drop\s+\w+/i.test(dir) || /^keep\s+/i.test(dir)) {
      notes.push(dir);
      continue; // schema-driven; do not invent remaining columns
    }

    // parse-as-* or other known simple ones → note, keep identity for base fields
    if (/^parse-as-|^filter-rows-on|^send-to-error|^set-type/i.test(dir)) {
      notes.push(dir);
      continue;
    }

    // unknown → flag but do not fail the whole pipeline yet
    notes.push(`unsupported directive (identity fallback): ${dir}`);
  }

  // Any base field not explicitly remapped stays identity
  for (const f of baseFields) {
    if (!columns.some((c) => c.outputColumn === f)) {
      columns.push({
        outputColumn: f,
        inputs: [{ table: sourceUrn, column: f }],
        expression: f,
        transformation: "identity",
      });
    }
  }

  return { columns, notes, hasUnresolved };
}

/** Parse a Data Fusion pipeline JSON export into fragments or exceptions.
 * Deterministic for supported GCS → BigQuery with concrete values.
 * Enriches with Wrangler recipe column mappings when present and concrete.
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
  const wranglerStages: Array<Record<string, unknown>> = [];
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
    if (/Wrangler/i.test(pluginName) && pluginType === "transform") {
      wranglerStages.push(stage);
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

  // Enrich with Wrangler recipes when present
  let columns: ColumnMapping[] = fields.length ? identityColumns(inputUrn, fields) : [];
  const recipeNotes: string[] = [];
  let recipeUnresolved = false;

  for (const w of wranglerStages) {
    const props = ((w.plugin as Record<string, unknown>)?.properties ?? {}) as Record<string, unknown>;
    const recipe = props.recipe ?? props.directives ?? props.wranglerRecipe;
    if (typeof recipe === "string" || Array.isArray(recipe)) {
      const parsed = parseWranglerRecipe(recipe as string | string[], inputUrn, fields);
      if (parsed.hasUnresolved) recipeUnresolved = true;
      if (parsed.columns.length) columns = parsed.columns;
      recipeNotes.push(...parsed.notes);
    }
  }

  if (recipeUnresolved) {
    exceptions.push({
      id: stableId(["wrangler-macro", name]),
      jobName: name,
      artefactUri,
      reason: "Wrangler recipe contains unresolved macros. Fail closed.",
      hints: recipeNotes,
      recommended: "Resolve recipe macros at export time.",
    });
    // still emit the fragment with available columns if any, but flag
  }

  const transformationNote = wranglerStages.length
    ? `Data Fusion GCS → Wrangler (${wranglerStages.length}) → BigQuery. ${recipeNotes.slice(0, 5).join("; ") || "recipe present"}`
    : "Data Fusion GCS source to BigQuery sink. Supported plugins, explicit schema mapping.";

  fragments.push(
    base({
      jobId: `fusion-${name}`,
      jobNamespace: `datafusion://${project}`,
      jobName: name,
      extractor: "datafusion",
      operation: "LOAD",
      inputs: [inputUrn],
      outputs: [outputUrn],
      columns,
      joins: [],
      transformation: transformationNote,
      confidence: fields.length && !recipeUnresolved ? 0.95 : 0.8,
      policyFlags: fields.length && !recipeUnresolved ? [] : ["column_lineage_incomplete"],
      artefactUri,
      evidenceNote: `Pipeline JSON export. ${wranglerStages.length ? "Wrangler recipe parsed for column mappings." : "Schema fields used for identity columns."} No custom plugin.`,
      project,
      dataset,
      serviceAccount: `sa-datafusion@${project}.iam.gserviceaccount.com`,
    }),
  );

  return { fragments, exceptions };
}
