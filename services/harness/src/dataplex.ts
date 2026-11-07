/**
 * Dataplex import (adapter zero).
 * Prefer native Dataplex lineage when it already exists.
 * This implementation is a realistic stub that returns structured gaps
 * matching the contracts used by the rest of the foundry.
 * Replace the body with a real Dataplex Data Lineage API client when credentials are available.
 */

export interface DataplexImportResult {
  imported: boolean;
  linksFound: number;
  links: Array<{ input: string; output: string; columnLevel: boolean }>;
  gaps: Array<{ code: string; severity: "high" | "medium" | "low"; description: string; recommendation: string }>;
}

export async function importDataplex(target: string): Promise<DataplexImportResult> {
  // Stub that mirrors real adapter-zero behaviour:
  // - some links already present
  // - typical gaps for Data Fusion custom plugins, dynamic SQL, load jobs
  return {
    imported: true,
    linksFound: 2,
    links: [
      { input: `gcs://landing/${target}`, output: `bigquery://${target}`, columnLevel: false },
      { input: `bigquery://${target}`, output: `bigquery://${target}_mart`, columnLevel: true },
    ],
    gaps: [
      {
        code: "CUSTOM_PLUGIN",
        severity: "high",
        description: "Data Fusion custom plugins or unresolved macros have no Dataplex column lineage.",
        recommendation: "Run the Data Fusion parser (fail-closed on macros) and publish only deterministic fragments.",
      },
      {
        code: "DYNAMIC_SQL",
        severity: "high",
        description: "Stored procedures with EXECUTE IMMEDIATE are not fully covered by native Dataplex.",
        recommendation: "Use the SQLGlot dynamic parser; quarantine unresolved statements.",
      },
      {
        code: "LOAD_JOB",
        severity: "medium",
        description: "BigQuery load jobs often lack column-level lineage in Dataplex.",
        recommendation: "Parse the load configuration or GCS manifest for identity mappings.",
      },
    ],
  };
}
