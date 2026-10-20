import { failedChecks, runEstate } from "./run";

const run = runEstate();
const failed = failedChecks(run.checks);
if (failed.length > 0) {
  for (const check of failed) console.error(`FAIL ${check.name}: ${check.detail}`);
  process.exit(1);
}
console.log(`${run.checks.length} engine checks passed`);
