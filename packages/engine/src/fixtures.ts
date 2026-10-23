import type { ChangeEvent, GraphColumn, QualityCheck } from "./types";
import type { SchemaCatalog } from "./sql";

export const CATALOG: SchemaCatalog = {
  "clinical-prod.clarity_raw.pat_enc": ["pat_enc_csn_id", "pat_id", "department_id", "hosp_admsn_time", "enc_type_c", "hsp_account_id"],
  "clinical-prod.clarity_raw.clarity_dep": ["department_id", "department_name", "rev_loc_id"],
  "clinical-prod.clarity_raw.hsp_account": ["hsp_account_id", "pat_id", "tot_chgs", "acct_class_ha_c"],
};

export const ENCOUNTER_SQL = `-- grain: one row per PAT_ENC_CSN_ID. Synthetic Clarity extract, not a patient record.
CREATE OR REPLACE TABLE \`clinical-prod.encounter_mart.encounter_fact\` AS
WITH enc AS (
  SELECT
    pat_enc_csn_id,
    pat_id,
    department_id,
    hosp_admsn_time,
    enc_type_c
  FROM \`clinical-prod.clarity_raw.pat_enc\`
),
dept AS (
  SELECT
    department_id,
    department_name,
    rev_loc_id
  FROM \`clinical-prod.clarity_raw.clarity_dep\`
)
SELECT
  enc.pat_enc_csn_id,
  enc.pat_id,
  dept.department_name,
  enc.hosp_admsn_time,
  CASE WHEN enc.enc_type_c = '3' THEN 'HOSPITAL' ELSE 'AMBULATORY' END AS encounter_class
FROM enc
INNER JOIN dept
  ON enc.department_id = dept.department_id
`;

export const PROCEDURE_SQL = `CREATE OR REPLACE PROCEDURE \`clinical-prod.encounter_mart.rebuild_slice\`(lookback_days INT64)
BEGIN
  DECLARE stmt STRING;
  SET stmt = CONCAT(
    'INSERT INTO \`clinical-prod.encounter_mart.encounter_fact\` ',
    'SELECT * FROM \`clinical-prod.clarity_raw.pat_enc\` WHERE TRUE'
  );
  EXECUTE IMMEDIATE stmt;
END;
`;

export const AMBIGUOUS_STAR = `SELECT *
FROM \`clinical-prod.clarity_raw.pat_enc\` e
JOIN \`clinical-prod.clarity_raw.clarity_dep\` d
  ON e.department_id = d.department_id
`;

export const STAR_WITH_CATALOG = `CREATE OR REPLACE TABLE \`clinical-prod.encounter_mart.pat_enc_copy\` AS
SELECT * FROM \`clinical-prod.clarity_raw.pat_enc\`
`;

export const SPARK_JOB = `df = (
    spark.read.format("bigquery")
    .option("table", "clinical-prod.clarity_raw.hsp_account")
    .load()
)
out = df.select(
    col("pat_id"),
    sum("tot_chgs").alias("total_charges"),
)
out.write.format("bigquery").option("table", "rev-cycle.finance_mart.account_summary").mode("overwrite").save()
`;

export const LANDING = [
  {
    epic: "CLARITY.PAT_ENC",
    gcs: "gcs://clarity-staging/clarity/pat_enc",
    table: "clinical-prod.clarity_raw.pat_enc",
    fields: ["pat_enc_csn_id", "pat_id", "department_id", "hosp_admsn_time", "enc_type_c", "hsp_account_id"],
    fusion: "clarity_pat_enc_land",
  },
  {
    epic: "CLARITY.CLARITY_DEP",
    gcs: "gcs://clarity-staging/clarity/clarity_dep",
    table: "clinical-prod.clarity_raw.clarity_dep",
    fields: ["department_id", "department_name", "rev_loc_id"],
    fusion: "clarity_dep_land",
  },
] as const;

export const HSP = {
  epic: "CLARITY.HSP_ACCOUNT",
  gcs: "gcs://clarity-staging/clarity/hsp_account",
  table: "clinical-prod.clarity_raw.hsp_account",
  fields: ["hsp_account_id", "pat_id", "tot_chgs", "acct_class_ha_c"],
} as const;

export const PROFILES = [
  { table: "clinical-prod.clarity_raw.pat_enc", column: "pat_enc_csn_id", rows: 1_240_000, distinct: 1_240_000, nulls: 0 },
  { table: "clinical-prod.clarity_raw.clarity_dep", column: "department_id", rows: 4_120, distinct: 4_120, nulls: 0 },
  { table: "clinical-prod.clarity_raw.pat_enc", column: "department_id", rows: 1_240_000, distinct: 3_980, nulls: 12 },
  { table: "clinical-prod.clarity_raw.hsp_account", column: "hsp_account_id", rows: 860_000, distinct: 860_000, nulls: 0 },
  { table: "clinical-prod.clarity_raw.pat_enc", column: "pat_id", rows: 1_240_000, distinct: 410_000, nulls: 0 },
];

export const DICTIONARY = [
  { table: "clinical-prod.clarity_raw.pat_enc", column: "pat_enc_csn_id", role: "primary" as const, epicName: "PAT_ENC.PAT_ENC_CSN_ID" },
  { table: "clinical-prod.clarity_raw.clarity_dep", column: "department_id", role: "primary" as const, epicName: "CLARITY_DEP.DEPARTMENT_ID" },
  { table: "clinical-prod.clarity_raw.hsp_account", column: "hsp_account_id", role: "primary" as const, epicName: "HSP_ACCOUNT.HSP_ACCOUNT_ID" },
  {
    table: "clinical-prod.clarity_raw.pat_enc",
    column: "pat_id",
    role: "foreign" as const,
    epicName: "PAT_ENC.PAT_ID",
    references: { table: "clinical-prod.clarity_raw.patient", column: "pat_id" },
  },
  {
    table: "clinical-prod.clarity_raw.pat_enc",
    column: "department_id",
    role: "foreign" as const,
    epicName: "PAT_ENC.DEPARTMENT_ID",
    references: { table: "clinical-prod.clarity_raw.clarity_dep", column: "department_id" },
  },
  {
    table: "clinical-prod.clarity_raw.pat_enc",
    column: "hsp_account_id",
    role: "foreign" as const,
    epicName: "PAT_ENC.HSP_ACCOUNT_ID",
    references: { table: "clinical-prod.clarity_raw.hsp_account", column: "hsp_account_id" },
  },
];

export const QUALITY: QualityCheck[] = [
  { id: "grain", dataset: "encounter_mart.encounter_fact", rule: "pat_enc_csn_id unique and not null", status: "pass", signal: "Profile distinct ratio 1.0 on the landed grain" },
  { id: "schema", dataset: "published events", rule: "Payload matches the versioned OpenLineage shape", status: "pass", signal: "Assembler gate, blocking" },
  { id: "provenance", dataset: "published edges", rule: "Every edge carries extractor, artefact and method", status: "pass", signal: "Assembler gate, blocking" },
  { id: "orphans", dataset: "clarity_raw.pat_enc.department_id", rule: "Department id exists on CLARITY_DEP", status: "warn", signal: "12 nulls and 3 orphan keys visible on the exception queue, not dropped" },
  { id: "ai", dataset: "rebuild_slice", rule: "No low-confidence AI edge is certified", status: "pass", signal: "Procedure quarantined before any model call" },
];

export const CHANGES: ChangeEvent[] = [
  { id: "chg-job", source: "bigquery.job.completed", project: "clinical-prod", resource: "job_20261018_encounter_fact", detail: "Query job finished in the compute project." },
  { id: "chg-gcs", source: "gcs.object.finalize", project: "clinical-prod", resource: "clarity-staging/clarity/pat_enc/dt=2026-10-18/", detail: "Nightly Clarity drop landed." },
  { id: "chg-dag", source: "composer.dag.updated", project: "clinical-prod", resource: "dags/clarity_curate.py", detail: "DAG file changed on the Composer bucket." },
  { id: "chg-fusion", source: "datafusion.pipeline.updated", project: "clinical-prod", resource: "clarity_pat_enc_land", detail: "Pipeline JSON exported from Data Fusion." },
  { id: "chg-spark", source: "dataproc.job.completed", project: "rev-cycle", resource: "hsp_account_summary", detail: "PySpark batch completed. Source is in Git, not executed here." },
  { id: "chg-fhir", source: "fhir.structuremap.updated", project: "clinical-prod", resource: "StructureMap/adt-a08-to-patient", detail: "HL7 to FHIR map or its StructureDefinitions changed." },
];

export const COLUMNS: GraphColumn[] = [
  {
    id: "epic",
    title: "Epic Clarity",
    nodes: [
      { id: "ext-pat-enc", title: "PAT_ENC", subtitle: "Clarity table", kind: "external", urn: "external://epic-clarity/CLARITY.PAT_ENC" },
      { id: "ext-dep", title: "CLARITY_DEP", subtitle: "Clarity table", kind: "external", urn: "external://epic-clarity/CLARITY.CLARITY_DEP" },
      { id: "ext-hsp", title: "HSP_ACCOUNT", subtitle: "Clarity table", kind: "external", urn: "external://epic-clarity/CLARITY.HSP_ACCOUNT" },
    ],
  },
  {
    id: "gcs",
    title: "GCS staging",
    nodes: [
      { id: "gcs-pat-enc", title: "pat_enc/", subtitle: "Avro drop", kind: "object", urn: "gcs://clarity-staging/clarity/pat_enc" },
      { id: "gcs-dep", title: "clarity_dep/", subtitle: "Avro drop", kind: "object", urn: "gcs://clarity-staging/clarity/clarity_dep" },
      { id: "gcs-hsp", title: "hsp_account/", subtitle: "Avro drop", kind: "object", urn: "gcs://clarity-staging/clarity/hsp_account" },
    ],
  },
  {
    id: "land",
    title: "Landing jobs",
    nodes: [
      { id: "fusion-pat-enc", title: "Data Fusion", subtitle: "clarity_pat_enc_land", kind: "job" },
      { id: "fusion-dep", title: "Data Fusion", subtitle: "clarity_dep_land", kind: "job" },
      { id: "load-hsp", title: "BQ load", subtitle: "hsp_account Avro", kind: "job" },
    ],
  },
  {
    id: "raw",
    title: "BigQuery raw",
    nodes: [
      { id: "raw-pat-enc", title: "pat_enc", subtitle: "clinical-prod.clarity_raw", kind: "table", urn: "bigquery://clinical-prod.clarity_raw.pat_enc" },
      { id: "raw-dep", title: "clarity_dep", subtitle: "clinical-prod.clarity_raw", kind: "table", urn: "bigquery://clinical-prod.clarity_raw.clarity_dep" },
      { id: "raw-hsp", title: "hsp_account", subtitle: "clinical-prod.clarity_raw", kind: "table", urn: "bigquery://clinical-prod.clarity_raw.hsp_account" },
    ],
  },
  {
    id: "transform",
    title: "Transforms",
    nodes: [
      { id: "job-composer", title: "Composer SQL", subtitle: "clarity_curate", kind: "job" },
      { id: "job-spark", title: "Dataproc", subtitle: "cross-project Spark", kind: "job" },
      { id: "job-proc", title: "rebuild_slice", subtitle: "Quarantined procedure", kind: "exception" },
    ],
  },
  {
    id: "mart",
    title: "Marts",
    nodes: [
      { id: "mart-encounter", title: "encounter_fact", subtitle: "clinical-prod.encounter_mart", kind: "table", urn: "bigquery://clinical-prod.encounter_mart.encounter_fact" },
      { id: "mart-account", title: "account_summary", subtitle: "rev-cycle.finance_mart", kind: "table", urn: "bigquery://rev-cycle.finance_mart.account_summary" },
    ],
  },
  {
    id: "sink",
    title: "Delivery",
    nodes: [{ id: "sink-collibra", title: "Collibra", subtitle: "OpenLineage via Edge", kind: "sink" }],
  },
];

export const URN_NODE: Record<string, string> = Object.fromEntries(
  COLUMNS.flatMap((col) => col.nodes.filter((n) => n.urn).map((n) => [n.urn as string, n.id])),
);

export const JOB_NODE: Record<string, string> = {
  "stage-pat-enc": "gcs-pat-enc",
  "stage-dep": "gcs-dep",
  "stage-hsp": "gcs-hsp",
  "fusion-pat-enc": "fusion-pat-enc",
  "fusion-dep": "fusion-dep",
  "load-hsp": "load-hsp",
  "composer-encounter": "job-composer",
  "spark-account": "job-spark",
};
