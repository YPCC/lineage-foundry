/**
 * Example: run the certification harness against a specific table.
 *
 * Usage (from repo root):
 *   # Offline / unit-test mode (no gateway required)
 *   LINEAGE_USE_ENGINE_DISPATCH=1 npx tsx services/harness/examples/certify-table.ts clinical-prod.clarity_raw.pat_enc
 *
 *   # Live mode (gateway must be running on :8787 and GCP ADC configured)
 *   npx tsx services/harness/examples/certify-table.ts clinical-prod.clarity_raw.pat_enc
 *
 * The first argument is the table (project.dataset.table or dataset.table).
 * GcpAuthGuard runs first and fails the run if credentials are missing.
 */

import { LineageHarness, EngineToolDispatch } from "../src/index.ts";

async function main() {
  const table = process.argv[2];
  if (!table) {
    console.error("Usage: npx tsx services/harness/examples/certify-table.ts <project.dataset.table>");
    process.exit(1);
  }

  const useEngine = process.env.LINEAGE_USE_ENGINE_DISPATCH === "1";
  const harness = useEngine
    ? new LineageHarness(undefined, new EngineToolDispatch())
    : new LineageHarness();

  const goal = `Analyze ${table} for L1 certification, discover upstream/downstream lineage, identify metadata gaps`;

  console.log(`Starting certification for: ${table}`);
  console.log(`Mode: ${useEngine ? "engine (offline)" : "live gateway MCP"}`);
  console.log(`Goal: ${goal}\n`);

  const run = await harness.start(goal);

  console.log("=== Run summary ===");
  console.log(`Run ID: ${run.runId}`);
  console.log(`Status: ${run.status}`);
  console.log(`Steps:`);
  for (const step of run.steps) {
    console.log(`  - ${step.name}: ${step.status}${step.evidence ? ` (${step.evidence})` : ""}${step.error ? ` ERROR: ${step.error}` : ""}`);
  }

  const report = await harness.getReport(run.runId);
  console.log("\n=== Certification report ===");
  console.log(JSON.stringify(report, null, 2));

  if (run.status === "failed") {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
