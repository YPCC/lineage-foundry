import { LineageHarness, EngineToolDispatch } from "./index.ts";
import { publishEdge } from "@lineage-foundry/engine";

async function main() {
  // Force engine dispatch so the self-check does not require a running gateway
  process.env.LINEAGE_USE_ENGINE_DISPATCH = "1";
  process.env.LINEAGE_GCP_AUTH = "skip";

  // Test 1: invented edge is rejected by publish_edge
  const rejected = publishEdge({ method: "inferred", reviewStatus: "proposed" });
  if (rejected.accepted !== false) {
    console.error("FAIL: invented edge was not rejected", rejected);
    process.exit(1);
  }
  console.log("PASS: invented edge rejected by publish gate");

  // Test 2: harness runs certification graph and records tool results
  const harness = new LineageHarness(undefined, new EngineToolDispatch());
  const run = await harness.start("Analyze clinical-prod.clarity_raw for L1 certification");
  if (run.status !== "completed") {
    console.error("FAIL: harness did not complete", run);
    process.exit(1);
  }
  if (!run.report) {
    console.error("FAIL: no report produced");
    process.exit(1);
  }
  console.log("PASS: harness completed certification graph and produced report");

  // Test 3: tool dispatch rejects publish without toolResultId
  const dispatch = new EngineToolDispatch();
  const bad = await dispatch.call("publish_edge", { method: "deterministic", reviewStatus: "reviewed" });
  const badResult = bad.result as { accepted?: boolean; error?: string; rejected?: boolean };
  if (badResult.accepted !== false && !badResult.error && !badResult.rejected) {
    console.error("FAIL: publish without toolResultId was accepted", badResult);
    process.exit(1);
  }
  console.log("PASS: publish_edge without toolResultId rejected");

  console.log("All harness self-checks passed");
  console.log("Live gateway MCP: set LINEAGE_MCP_URL or start gateway on :8787 and omit LINEAGE_USE_ENGINE_DISPATCH");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
