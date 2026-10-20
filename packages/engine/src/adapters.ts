import { bqUrn, isThreePart, projectOf, stableId, tableName } from "./identity";
import { parseBigQueryScript } from "./sql";
import type { ColumnMapping, ExceptionItem, Fragment } from "./types";
import { OBSERVED_AT } from "./types";
import { CATALOG, ENCOUNTER_SQL, HSP, LANDING, PROCEDURE_SQL, SPARK_JOB } from "./fixtures";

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

function identityColumns(source: string, fields: readonly string[]): ColumnMapping[] {
  return fields.map((column) => ({
    outputColumn: column,
    inputs: [{ table: source, column }],
    expression: column,
    transformation: "identity" as const,
  }));
}

export function extractEstate(): { fragments: Fragment[]; quarantined: ExceptionItem[] } {
  const fragments: Fragment[] = [];
  for (const landing of LANDING) {
    const external = `external://epic-clarity/${landing.epic}`;
    fragments.push(
      base({
        jobId: landing.epic.endsWith("PAT_ENC") ? "stage-pat-enc" : "stage-dep",
        jobNamespace: "gcs://clarity-staging",
        jobName: `clarity-drop.${landing.epic}`,
        extractor: "gcs-staging",
        operation: "COPY",
        inputs: [external],
        outputs: [landing.gcs],
        columns: identityColumns(external, landing.fields),
        joins: [],
        transformation: "Epic Clarity extract dropped to Avro. Column names taken from the landing manifest.",
        confidence: 0.93,
        policyFlags: [],
        artefactUri: `${landing.gcs}/_manifest.json`,
        evidenceNote: "Manifest field list. Clarity itself is not parsed.",
        project: "clinical-prod",
        dataset: "clarity-staging",
        serviceAccount: "sa-clarity-extract@clinical-prod.iam.gserviceaccount.com",
      }),
    );
    fragments.push(
      base({
        jobId: landing.epic.endsWith("PAT_ENC") ? "fusion-pat-enc" : "fusion-dep",
        jobNamespace: "datafusion://clinical-prod",
        jobName: landing.fusion,
        extractor: "datafusion",
        operation: "LOAD",
        inputs: [landing.gcs],
        outputs: [bqUrn(landing.table)],
        columns: identityColumns(landing.gcs, landing.fields),
        joins: [],
        transformation: "Data Fusion GCS source to BigQuery sink. Supported plugins, explicit schema mapping.",
        confidence: 0.95,
        policyFlags: [],
        artefactUri: `datafusion://clinical-prod/pipelines/${landing.fusion}.json`,
        evidenceNote: "Pipeline JSON export. No custom plugin on this path.",
        project: "clinical-prod",
        dataset: landing.table.split(".")[1],
        serviceAccount: "sa-datafusion@clinical-prod.iam.gserviceaccount.com",
      }),
    );
  }

  fragments.push(
    base({
      jobId: "stage-hsp",
      jobNamespace: "gcs://clarity-staging",
      jobName: "clarity-drop.CLARITY.HSP_ACCOUNT",
      extractor: "gcs-staging",
      operation: "COPY",
      inputs: [`external://epic-clarity/${HSP.epic}`],
      outputs: [HSP.gcs],
      columns: identityColumns(`external://epic-clarity/${HSP.epic}`, HSP.fields),
      joins: [],
      transformation: "Epic Clarity extract dropped to Avro.",
      confidence: 0.93,
      policyFlags: [],
      artefactUri: `${HSP.gcs}/_manifest.json`,
      evidenceNote: "Manifest field list.",
      project: "clinical-prod",
      dataset: "clarity-staging",
    }),
  );
  fragments.push(
    base({
      jobId: "load-hsp",
      jobNamespace: "bigquery://clinical-prod",
      jobName: "load_hsp_account",
      extractor: "bigquery-load",
      operation: "LOAD",
      inputs: [HSP.gcs],
      outputs: [bqUrn(HSP.table)],
      columns: identityColumns(HSP.gcs, HSP.fields),
      joins: [],
      transformation: "BigQuery load job from GCS Avro. Job configuration is the evidence.",
      confidence: 0.97,
      policyFlags: [],
      artefactUri: "bigquery-job://clinical-prod/us/load_hsp_account_20261018",
      evidenceNote: "JOBS_BY_PROJECT load configuration: sourceUris and destinationTable.",
      project: "clinical-prod",
      dataset: "clarity_raw",
      serviceAccount: "sa-clarity-load@clinical-prod.iam.gserviceaccount.com",
    }),
  );

  const parsed = parseBigQueryScript(ENCOUNTER_SQL, CATALOG);
  const statement = parsed.statements[0];
  if (statement?.target && statement.query.unresolved.length === 0) {
    const outputs = [bqUrn(statement.target)];
    const inputs = statement.query.inputs.map((t) => bqUrn(t));
    fragments.push(
      base({
        jobId: "composer-encounter",
        jobNamespace: "composer://clinical-prod",
        jobName: "clarity_curate.build_encounter_mart",
        extractor: "composer-sql",
        operation: "CTAS",
        inputs,
        outputs,
        columns: statement.query.outputs.map((col) => ({
          outputColumn: col.name,
          inputs: col.inputs,
          expression: col.expression,
          transformation: col.transformation,
        })),
        joins: statement.query.joins,
        transformation: "BigQueryInsertJobOperator SQL file, parsed deterministically.",
        confidence: 0.96,
        policyFlags: [],
        artefactUri: "git://clinical-prod/dags/sql/encounter_fact.sql",
        evidenceNote: "DAG task points at this file. Query text also appears on the BigQuery job.",
        project: "clinical-prod",
        dataset: "encounter_mart",
        serviceAccount: "sa-clarity-curate@clinical-prod.iam.gserviceaccount.com",
      }),
    );
  }

  const spark = parseSpark(SPARK_JOB);
  if (spark.fragment) fragments.push(spark.fragment);

  const quarantined: ExceptionItem[] = [];
  if (parsed.exceptions.length || !statement) {
    quarantined.push({
      id: "sql-encounter",
      jobName: "clarity_curate.build_encounter_mart",
      artefactUri: "git://clinical-prod/dags/sql/encounter_fact.sql",
      reason: parsed.exceptions.map((e) => e.reason).join(" ") || "Encounter SQL did not parse.",
      hints: parsed.exceptions.flatMap((e) => e.hints),
      recommended: "Fix the deterministic parser coverage. Do not send this statement to Gemini if it is ordinary SQL.",
    });
  }
  const procedure = parseBigQueryScript(PROCEDURE_SQL, CATALOG);
  for (const exception of procedure.exceptions) {
    quarantined.push({
      id: stableId(["proc", exception.reason]),
      jobName: "encounter_mart.rebuild_slice",
      artefactUri: "bigquery://clinical-prod.encounter_mart.rebuild_slice",
      reason: exception.reason,
      hints: exception.hints,
      recommended: "Queue for Gemini with the routine body, resolved catalog, and no row values. Returned edges stay proposed until a steward approves them.",
    });
  }
  if (spark.exception) quarantined.push(spark.exception);
  return { fragments, quarantined };
}

function parseSpark(code: string): { fragment?: Fragment; exception?: ExceptionItem } {
  if (/\b(exec|eval)\s*\(/.test(code)) {
    return {
      exception: {
        id: "spark-dynamic",
        jobName: "hsp_account_summary",
        artefactUri: "git://clinical-prod/jobs/hsp_account_summary.py",
        reason: "Spark source calls exec or eval. Refusing to run submitted code.",
        hints: [],
        recommended: "Static extraction only. Dynamic paths go to the exception queue.",
      },
    };
  }
  const tables = [...code.matchAll(/option\(\s*"table"\s*,\s*"([^"]+)"\s*\)/g)].map((m) => tableName(m[1]));
  if (tables.length < 2 || tables.some((t) => !isThreePart(t))) {
    return {
      exception: {
        id: "spark-unparsed",
        jobName: "hsp_account_summary",
        artefactUri: "git://clinical-prod/jobs/hsp_account_summary.py",
        reason: "Could not read both a BigQuery source and a BigQuery sink from static option(\"table\") calls.",
        hints: tables,
        recommended: "Prefer the Dataproc OpenLineage producer. Use Gemini only for the unreadable remainder, with no code execution.",
      },
    };
  }
  const [source, sink] = tables;
  const columns: ColumnMapping[] = [];
  const select = /def\s|select\(\s*([\s\S]*?)\n\)/.exec(code);
  const body = select?.[1] ?? "";
  const colRe = /col\(\s*"([A-Za-z_][\w]*)"\s*\)/g;
  const aggRe = /(?:sum|avg|min|max|count)\(\s*"([A-Za-z_][\w]*)"\s*\)\.alias\(\s*"([A-Za-z_][\w]*)"\s*\)/g;
  let match: RegExpExecArray | null;
  while ((match = colRe.exec(body))) {
    columns.push({
      outputColumn: match[1].toLowerCase(),
      inputs: [{ table: source, column: match[1].toLowerCase() }],
      expression: `col("${match[1]}")`,
      transformation: "identity",
    });
  }
  while ((match = aggRe.exec(body))) {
    columns.push({
      outputColumn: match[2].toLowerCase(),
      inputs: [{ table: source, column: match[1].toLowerCase() }],
      expression: match[0],
      transformation: "expression",
    });
  }
  const flags = projectOf(bqUrn(source)) !== projectOf(bqUrn(sink)) ? ["cross_project"] : [];
  if (!columns.length) flags.push("column_lineage_incomplete");
  return {
    fragment: base({
      jobId: "spark-account",
      jobNamespace: "dataproc://rev-cycle",
      jobName: "hsp_account_summary",
      extractor: "dataproc-static",
      operation: "SPARK",
      inputs: [bqUrn(source)],
      outputs: [bqUrn(sink)],
      columns,
      joins: [],
      transformation: "Static PySpark read and write. The script was not executed.",
      confidence: columns.length ? 0.84 : 0.72,
      policyFlags: flags,
      artefactUri: "git://clinical-prod/jobs/hsp_account_summary.py",
      evidenceNote: "Source repo plus Dataproc job id. Native Spark OpenLineage should be preferred when the runtime agent is installed; this parser covers the retrospective gap.",
      project: projectOf(bqUrn(sink)) ?? "rev-cycle",
      dataset: sink.split(".")[1] ?? "",
      serviceAccount: "sa-spark@rev-cycle.iam.gserviceaccount.com",
    }),
  };
}

