import { CATALOG, MCP_TOOLS, parseBigQueryScript, publishEdge, runEstate } from "@lineage-foundry/engine";

export interface McpRequest {
  jsonrpc?: string;
  id?: unknown;
  method?: string;
  params?: { name?: string; arguments?: Record<string, unknown> };
}

const INPUTS: Record<string, object> = {
  parse_sql: { type: "object", properties: { sql: { type: "string" } }, required: ["sql"] },
  parse_spark: { type: "object", properties: { source: { type: "string" } } },
  parse_pipeline: { type: "object", properties: { manifest: { type: "string" } } },
  query_lineage: { type: "object", properties: { column: { type: "string" } }, required: ["column"] },
  propose_exception: { type: "object", properties: { exceptionId: { type: "string" } }, required: ["exceptionId"] },
  publish_edge: {
    type: "object",
    properties: { method: { type: "string" }, reviewStatus: { type: "string" }, toolResultId: { type: "string" } },
    required: ["method", "reviewStatus"],
  },
};

export function handleMcp(message: unknown): { jsonrpc: "2.0"; id: unknown; result?: unknown; error?: { code: number; message: string } } {
  const request = message && typeof message === "object" ? (message as McpRequest) : {};
  const id = request.id ?? null;
  if (request.method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        tools: MCP_TOOLS.map((tool) => ({
          name: tool.name,
          description: `${tool.description} ${tool.binds}.`,
          inputSchema: INPUTS[tool.name] ?? { type: "object" },
        })),
      },
    };
  }
  if (request.method === "tools/call") {
    const name = request.params?.name;
    if (!name) return { jsonrpc: "2.0", id, error: { code: -32602, message: "missing tool name" } };
    const result = callTool(name, request.params?.arguments ?? {});
    return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result, isError: "error" in result } };
  }
  return { jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } };
}

function callTool(name: string, args: Record<string, unknown>): object {
  switch (name) {
    case "parse_sql": {
      if (typeof args.sql !== "string") return { error: "sql must be a string" };
      return { ...parseBigQueryScript(args.sql, CATALOG) };
    }
    case "query_lineage": {
      const column = typeof args.column === "string" ? args.column : "";
      const hits = runEstate().fragments.flatMap((fragment) =>
        fragment.columns.filter((item) => item.outputColumn === column).map((item) => ({ jobId: fragment.jobId, method: fragment.method, column: item })),
      );
      return { column, hits };
    }
    case "publish_edge":
      return publishEdge({
        method: typeof args.method === "string" ? args.method : "",
        reviewStatus: typeof args.reviewStatus === "string" ? args.reviewStatus : "",
        toolResultId: typeof args.toolResultId === "string" ? args.toolResultId : undefined,
      });
    case "propose_exception": {
      if (typeof args.exceptionId !== "string" || args.exceptionId.length === 0) {
        return { unlocked: false, invoked: false, reason: "propose_exception requires an exception id from a parser tool." };
      }
      return {
        unlocked: true,
        invoked: false,
        exceptionId: args.exceptionId,
        reason: "The model slot is unlocked and this server does not call it. A proposal would still fail publish_edge.",
      };
    }
    case "parse_spark":
    case "parse_pipeline":
      return { error: "This host does not parse free text for that tool. The sample adapters run inside GET /api/workbench." };
    default:
      return { error: `Unknown tool ${name}` };
  }
}
