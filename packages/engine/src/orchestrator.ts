import type { ChangeEvent, OrchestratorPlan } from "./types";

/** Routes a change to adapters. It does not invent lineage edges. */
export function routeChange(event: ChangeEvent): OrchestratorPlan {
  switch (event.source) {
    case "bigquery.job.completed":
      return {
        eventId: event.id,
        adapters: ["bigquery"],
        parsers: ["sql-subset", "procedure-scan"],
        gemini: false,
        note: "Read the job from JOBS_BY_PROJECT. Parse static SQL. Quarantine EXECUTE IMMEDIATE. Do not call a model first.",
      };
    case "gcs.object.finalize":
      return {
        eventId: event.id,
        adapters: ["gcs-staging"],
        parsers: ["landing-manifest"],
        gemini: false,
        note: "A Clarity drop is a copy edge from the external system to the object. Parsing starts at the next load or fusion job.",
      };
    case "composer.dag.updated":
      return {
        eventId: event.id,
        adapters: ["composer"],
        parsers: ["dag-ast", "sql-subset"],
        gemini: false,
        note: "Parse the DAG. Supported operators can also come from the OpenLineage Airflow provider. PythonOperator with no SQL file is an exception, not a guess.",
      };
    case "datafusion.pipeline.updated":
      return {
        eventId: event.id,
        adapters: ["datafusion"],
        parsers: ["pipeline-json"],
        gemini: false,
        note: "Supported source and sink plugins are deterministic. Custom plugins and unresolved macros go to the exception queue.",
      };
    case "dataproc.job.completed":
      return {
        eventId: event.id,
        adapters: ["dataproc"],
        parsers: ["spark-static", "dataproc-openlineage"],
        gemini: false,
        note: "Prefer the Dataproc OpenLineage producer. Static source is the retrospective fallback. Never execute the submission.",
      };
    case "fhir.structuremap.updated":
      return {
        eventId: event.id,
        adapters: ["hl7-fhir"],
        parsers: ["structuremap", "structuredefinition"],
        gemini: false,
        note: "Read the StructureMap against the StructureDefinitions it names. Do not execute the mapping engine. evaluate and undeclared elements are exceptions.",
      };
    default:
      return { eventId: event.id, adapters: [], parsers: [], gemini: false, note: "No adapter." };
  }
}
