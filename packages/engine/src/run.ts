import { publishable, toOpenLineage } from "./assembler";
import { detectCycles } from "./assembler";
import { extractEstate } from "./adapters";
import { AMBIGUOUS_STAR, CATALOG, CHANGES, COLUMNS, ENCOUNTER_SQL, JOB_NODE, PROCEDURE_SQL, QUALITY, STAR_WITH_CATALOG, URN_NODE } from "./fixtures";
import { bqUrn } from "./identity";
import { proposeKeys } from "./keys";
import { agentChecks } from "./agents";
import { routeChange } from "./orchestrator";
import { adaptStructureMap, SAMPLE_HL7_DEFINITION, SAMPLE_PATIENT_DEFINITION, SAMPLE_STRUCTURE_MAP } from "./fhir-map";
import { parseBigQueryScript } from "./sql";
import { parseDataFusionPipeline } from "./datafusion";
import type { Check, EstateRun, GraphEdge } from "./types";

export function runEstate(): EstateRun {
  const extracted = extractEstate();
  const fragments = publishable(extracted.fragments);
  const events = fragments.map(toOpenLineage);
  const keys = proposeKeys(fragments);
  const edges = buildEdges(fragments, extracted.quarantined);
  const checks = evaluate(fragments, extracted.quarantined, events);
  return {
    fragments,
    quarantined: extracted.quarantined,
    keys,
    quality: QUALITY,
    events,
    plans: CHANGES.map(routeChange),
    columns: COLUMNS,
    edges,
    checks,
  };
}

function buildEdges(fragments: EstateRun["fragments"], quarantined: EstateRun["quarantined"]): GraphEdge[] {
  const edges: GraphEdge[] = [];
  const add = (from: string, to: string, label: string, published: boolean) => {
    if (!from || !to || from === to) return;
    if (edges.some((e) => e.from === from && e.to === to && e.published === published)) return;
    edges.push({ from, to, label, published });
  };
  for (const fragment of fragments) {
    const jobNode = JOB_NODE[fragment.jobId];
    const inputs = fragment.inputs.map((urn) => URN_NODE[urn]).filter(Boolean);
    const outputs = fragment.outputs.map((urn) => URN_NODE[urn]).filter(Boolean);
    if (jobNode && (inputs.includes(jobNode) || outputs.includes(jobNode))) {
      for (const input of inputs) for (const output of outputs) add(input, output, fragment.extractor, true);
    } else if (jobNode) {
      for (const input of inputs) add(input, jobNode, fragment.extractor, true);
      for (const output of outputs) add(jobNode, output, fragment.operation, true);
    }
    for (const output of outputs) {
      if (output.startsWith("mart-") || output.startsWith("raw-")) add(output, "sink-collibra", "OpenLineage", true);
    }
  }
  for (const item of quarantined) {
    if (!item.jobName.includes("rebuild_slice")) continue;
    for (const hint of item.hints) {
      const node = URN_NODE[bqUrn(hint)];
      if (!node) continue;
      const inserted = new RegExp(`INSERT\\s+INTO\\s+\`[^\`]*${hint.split(".").pop()}\``, "i").test(PROCEDURE_SQL);
      if (inserted && hint.includes("encounter_fact")) add("job-proc", node, "not published", false);
      else add(node, "job-proc", "hint only", false);
    }
  }
  return edges;
}

function evaluate(fragments: EstateRun["fragments"], quarantined: EstateRun["quarantined"], events: EstateRun["events"]): Check[] {
  const composer = fragments.find((f) => f.jobId === "composer-encounter");
  const column = (name: string) => composer?.columns.find((c) => c.outputColumn === name);
  const pat = column("pat_id");
  const klass = column("encounter_class");
  const dept = column("department_name");
  const fusion = fragments.find((f) => f.jobId === "fusion-pat-enc");
  const spark = fragments.find((f) => f.jobId === "spark-account");
  const star = parseBigQueryScript(STAR_WITH_CATALOG, CATALOG);
  const ambiguous = parseBigQueryScript(AMBIGUOUS_STAR, CATALOG);
  const procedure = parseBigQueryScript(PROCEDURE_SQL, CATALOG);
  const encounter = parseBigQueryScript(ENCOUNTER_SQL, CATALOG);
  const fhir = adaptStructureMap(SAMPLE_STRUCTURE_MAP, [SAMPLE_HL7_DEFINITION, SAMPLE_PATIENT_DEFINITION]);
  const fhirBare = adaptStructureMap(SAMPLE_STRUCTURE_MAP, []);
  const family = fhir.fragments[0]?.columns.find((c) => c.outputColumn === "name.family");
  const given = fhir.fragments[0]?.columns.find((c) => c.outputColumn === "name.given");
  const birth = fhir.fragments[0]?.columns.find((c) => c.outputColumn === "birthDate");
  const planted = detectCycles([
    { ...fragments[0], inputs: ["bigquery://a.b.c"], outputs: ["bigquery://a.b.d"] },
    { ...fragments[0], inputs: ["bigquery://a.b.d"], outputs: ["bigquery://a.b.c"] },
  ]);
  const composerEvent = events.find((e) => e.job.name.includes("build_encounter_mart"));

  const simpleFusion = parseDataFusionPipeline(
    {
      name: "clarity_pat_enc_land",
      config: {
        stages: [
          {
            name: "GCS",
            plugin: {
              name: "GCS",
              type: "batchsource",
              properties: {
                path: "gs://clarity-staging/clarity/pat_enc/",
                format: "avro",
                schema: JSON.stringify({
                  fields: [{ name: "pat_enc_csn_id" }, { name: "pat_id" }, { name: "department_id" }],
                }),
              },
            },
          },
          {
            name: "BigQuery",
            plugin: {
              name: "BigQuery",
              type: "batchsink",
              properties: {
                dataset: "clarity_raw",
                table: "pat_enc",
                schema: JSON.stringify({
                  fields: [{ name: "pat_enc_csn_id" }, { name: "pat_id" }, { name: "department_id" }],
                }),
              },
            },
          },
        ],
      },
    },
    "datafusion://clinical-prod/pipelines/clarity_pat_enc_land.json",
  );

  const wranglerFusion = parseDataFusionPipeline(
    {
      name: "clarity_with_wrangler",
      config: {
        stages: [
          {
            name: "GCS",
            plugin: {
              name: "GCS",
              type: "batchsource",
              properties: {
                path: "gs://clarity-staging/clarity/pat_enc/",
                schema: JSON.stringify({ fields: [{ name: "pat_id" }, { name: "enc_type_c" }] }),
              },
            },
          },
          {
            name: "Wrangler",
            plugin: {
              name: "Wrangler",
              type: "transform",
              properties: {
                recipe: "set-column encounter_class CASE WHEN enc_type_c = '1' THEN 'inpatient' ELSE 'outpatient' END\nrename pat_id patient_id",
              },
            },
          },
          {
            name: "BigQuery",
            plugin: {
              name: "BigQuery",
              type: "batchsink",
              properties: {
                dataset: "clarity_raw",
                table: "pat_enc",
                schema: JSON.stringify({ fields: [{ name: "pat_id" }, { name: "enc_type_c" }, { name: "encounter_class" }, { name: "patient_id" }] }),
              },
            },
          },
        ],
      },
    },
    "datafusion://clinical-prod/pipelines/wrangler.json",
  );

  const macroFusion = parseDataFusionPipeline(
    {
      name: "dynamic_gcs_bq",
      config: {
        stages: [
          {
            name: "GCS",
            plugin: {
              name: "GCS",
              type: "batchsource",
              properties: { path: "gs://bucket/incremental/${file.name}" },
            },
          },
          {
            name: "BigQuery",
            plugin: {
              name: "BigQuery",
              type: "batchsink",
              properties: { dataset: "${bq.dataset}", table: "${table.name}" },
            },
          },
        ],
      },
    },
    "datafusion://clinical-prod/pipelines/dynamic.json",
  );

  const argSetterFusion = parseDataFusionPipeline(
    {
      name: "reusable_from_gcs_json",
      config: {
        stages: [
          {
            name: "ArgSetter",
            plugin: {
              name: "GCSArgumentSetter",
              type: "action",
              properties: { url: "gs://reusable-pipeline-tutorial/args.json" },
            },
          },
          {
            name: "GCS",
            plugin: {
              name: "GCS",
              type: "batchsource",
              properties: { path: "${input.path}" },
            },
          },
          {
            name: "BigQuery",
            plugin: {
              name: "BigQuery",
              type: "batchsink",
              properties: { dataset: "raw", table: "emails" },
            },
          },
        ],
      },
    },
    "datafusion://clinical-prod/pipelines/reusable.json",
  );

  const wranglerExpr = wranglerFusion.fragments[0]?.columns.find((c) => c.outputColumn === "encounter_class");
  const wranglerRename = wranglerFusion.fragments[0]?.columns.find((c) => c.outputColumn === "patient_id");

  const checks: Check[] = [
    { name: "Encounter SQL parses", pass: encounter.statements.length === 1 && encounter.exceptions.length === 0, detail: encounter.exceptions[0]?.reason ?? "CTAS accepted" },
    { name: "pat_id comes from pat_enc", pass: !!pat?.inputs.some((i) => i.table.endsWith("pat_enc") && i.column === "pat_id"), detail: pat ? pat.inputs.map((i) => `${i.table}.${i.column}`).join(", ") : "missing" },
    { name: "encounter_class comes from enc_type_c", pass: klass?.transformation === "expression" && !!klass.inputs.some((i) => i.column === "enc_type_c"), detail: klass?.expression ?? "missing" },
    { name: "department_name comes from clarity_dep", pass: !!dept?.inputs.some((i) => i.table.endsWith("clarity_dep") && i.column === "department_name"), detail: dept ? dept.inputs.map((i) => i.column).join(", ") : "missing" },
    { name: "Data Fusion lands pat_enc", pass: fusion?.inputs[0]?.startsWith("gcs://") === true && fusion.outputs[0]?.includes("pat_enc") === true, detail: fusion?.jobName ?? "missing" },
    { name: "Spark crosses projects", pass: spark?.policyFlags.includes("cross_project") === true && spark.outputs[0]?.includes("rev-cycle.") === true, detail: spark?.outputs[0] ?? "missing" },
    { name: "Dynamic procedure publishes nothing", pass: procedure.statements.length === 0 && quarantined.some((q) => q.jobName.includes("rebuild_slice")), detail: procedure.exceptions[0]?.reason ?? "no exception" },
    { name: "Ambiguous SELECT * is refused", pass: ambiguous.statements.length === 0 && ambiguous.exceptions.length === 1, detail: ambiguous.exceptions[0]?.reason ?? "accepted" },
    { name: "SELECT * expands from the catalog", pass: (star.statements[0]?.query.outputs.length ?? 0) >= 6, detail: `${star.statements[0]?.query.outputs.length ?? 0} columns` },
    { name: "No inferred edge is published", pass: fragments.every((f) => f.method === "deterministic"), detail: `${fragments.length} published fragments` },
    { name: "Composer event carries column lineage", pass: Boolean(composerEvent && "columnLineage" in (composerEvent.outputs[0]?.facets ?? {})), detail: composerEvent?.schemaURL ?? "missing event" },
    { name: "Cycle detector finds a planted cycle", pass: planted.length > 0, detail: planted.length ? planted[0].join(" → ") : "none" },
    { name: "Live estate has no cycle", pass: detectCycles(fragments).length === 0, detail: "table graph is acyclic" },
    { name: "Orchestrator never turns Gemini on", pass: CHANGES.map(routeChange).every((p) => p.gemini === false && p.adapters.length > 0), detail: "models are not the router" },
    { name: "HL7 PID-5.1 copies to Patient.name.family", pass: family?.transformation === "identity" && family.inputs[0]?.column === "PID-5.1" && fhir.fragments[0]?.inputs[0] === "hl7://v2/ADT_A08" && fhir.fragments[0]?.outputs[0] === "fhir://r4/Patient", detail: family?.inputs.map((i) => i.column).join(", ") ?? "missing" },
    { name: "Nested HL7 component resolves to PID-5.2", pass: given?.inputs[0]?.column === "PID-5.2" && given.outputColumn === "name.given", detail: given?.inputs[0]?.column ?? "missing" },
    { name: "PID-7 truncate is an expression, not a copy", pass: birth?.transformation === "expression" && birth.expression === "truncate", detail: birth?.expression ?? "missing" },
    { name: "evaluate and undeclared fields are not edges", pass: !fhir.fragments[0]?.columns.some((c) => c.outputColumn === "gender" || c.outputColumn === "meta.tag" || c.outputColumn === "name") && fhir.quarantined.length === 3, detail: fhir.quarantined.map((q) => q.reason).join(" | ") },
    { name: "A StructureMap without definitions publishes nothing", pass: fhirBare.fragments.length === 0 && fhirBare.quarantined.length === 1, detail: fhirBare.quarantined[0]?.reason ?? "published" },
    { name: "Data Fusion simple GCS to BQ produces fragment", pass: simpleFusion.fragments.length === 1 && simpleFusion.exceptions.length === 0 && simpleFusion.fragments[0].outputs[0].includes("pat_enc") && simpleFusion.fragments[0].columns.length === 3, detail: simpleFusion.fragments[0]?.jobName ?? "missing" },
    { name: "Data Fusion Wrangler captures expression and rename", pass: !!wranglerExpr && wranglerExpr.transformation === "expression" && wranglerExpr.expression.includes("enc_type_c") && !!wranglerRename && wranglerRename.transformation === "identity" && wranglerRename.inputs[0]?.column === "pat_id", detail: wranglerExpr?.expression ?? "missing" },
    { name: "Data Fusion macros fail closed", pass: macroFusion.fragments.length === 0 && macroFusion.exceptions.some((e) => e.reason.includes("macros")), detail: macroFusion.exceptions[0]?.reason ?? "no exception" },
    { name: "Data Fusion Argument Setter fails closed", pass: argSetterFusion.fragments.length === 0 && argSetterFusion.exceptions.some((e) => e.reason.includes("Argument Setter")), detail: argSetterFusion.exceptions[0]?.reason ?? "no exception" },
    ...agentChecks(fragments),
  ];
  return checks;
}

export function failedChecks(checks: Check[]): Check[] {
  return checks.filter((c) => !c.pass);
}
