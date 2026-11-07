import type { ToolDispatch } from "./types";
import { publishEdge } from "@lineage-foundry/engine";

/**
 * Tool dispatch that enforces the publish gate.
 * Invented edges (no toolResultId or non-deterministic) are rejected.
 * Used for unit tests that do not require a running gateway.
 */
export class EngineToolDispatch implements ToolDispatch {
  private counter = 0;

  async call(toolName: string, args: Record<string, unknown>): Promise<{ toolResultId: string; result: unknown }> {
    const toolResultId = `tr-${++this.counter}`;

    if (toolName === "publish_edge") {
      const result = publishEdge({
        method: typeof args.method === "string" ? args.method : "",
        reviewStatus: typeof args.reviewStatus === "string" ? args.reviewStatus : "",
        toolResultId: typeof args.toolResultId === "string" ? args.toolResultId : undefined,
      });
      return { toolResultId, result };
    }

    return {
      toolResultId,
      result: { ok: true, tool: toolName, args, note: "engine stub" },
    };
  }
}

/**
 * Live tool dispatch against the gateway MCP endpoint.
 * Sends JSON-RPC tools/call to POST /mcp and returns the structured result.
 */
export class GatewayMcpToolDispatch implements ToolDispatch {
  private counter = 0;

  constructor(private endpoint = process.env.LINEAGE_MCP_URL ?? "http://127.0.0.1:8787/mcp") {}

  async call(toolName: string, args: Record<string, unknown>): Promise<{ toolResultId: string; result: unknown }> {
    const toolResultId = `tr-${++this.counter}`;
    const id = `mcp-${Date.now()}-${this.counter}`;

    const body = {
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: { name: toolName, arguments: args },
    };

    const response = await fetch(this.endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      return {
        toolResultId,
        result: { error: `gateway MCP returned ${response.status}`, status: response.status },
      };
    }

    const payload = (await response.json()) as {
      result?: { structuredContent?: unknown; content?: unknown; isError?: boolean };
      error?: { code: number; message: string };
    };

    if (payload.error) {
      return { toolResultId, result: { error: payload.error.message, code: payload.error.code } };
    }

    const structured = payload.result?.structuredContent ?? payload.result;
    return { toolResultId, result: structured ?? { error: "empty MCP result" } };
  }
}

/** Default dispatch: live gateway when LINEAGE_MCP_URL is set or gateway is expected; otherwise engine for tests. */
export function createToolDispatch(): ToolDispatch {
  if (process.env.LINEAGE_USE_ENGINE_DISPATCH === "1") return new EngineToolDispatch();
  return new GatewayMcpToolDispatch();
}
