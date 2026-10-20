import { ENCOUNTER_SQL } from "@lineage-foundry/engine";
import { handleMcp } from "./server";

function call(method: string, params?: { name: string; arguments?: Record<string, unknown> }) {
  return handleMcp({ jsonrpc: "2.0", id: 1, method, params });
}

const listed = call("tools/list");
const names = (listed.result as { tools: { name: string }[] }).tools.map((tool) => tool.name);
if (!names.includes("parse_sql") || !names.includes("publish_edge")) {
  throw new Error(`tool list missing parsers: ${names.join(",")}`);
}

const parsed = call("tools/call", { name: "parse_sql", arguments: { sql: ENCOUNTER_SQL } });
const structured = (parsed.result as { structuredContent: { statements?: { query: { outputs: { name: string }[] } }[] } }).structuredContent;
const columns = structured.statements?.[0]?.query.outputs.map((column) => column.name) ?? [];
if (!columns.includes("encounter_class")) throw new Error("parse_sql did not resolve encounter_class");

const forged = call("tools/call", { name: "publish_edge", arguments: { method: "deterministic", reviewStatus: "not_required" } });
const decision = (forged.result as { structuredContent: { accepted: boolean } }).structuredContent;
if (decision.accepted) throw new Error("publish_edge accepted an edge with no tool id");

const model = call("tools/call", { name: "propose_exception", arguments: { exceptionId: "exception-rebuild-slice" } });
const slot = (model.result as { structuredContent: { invoked: boolean } }).structuredContent;
if (slot.invoked) throw new Error("model slot was invoked");

console.log("mcp checks passed");
