import type { ToolDispatch } from "./types";
import { publishEdge } from "@lineage-foundry/engine";

/**
 * Tool dispatch that enforces the publish gate.
 * Invented edges (no toolResultId or non-deterministic) are rejected.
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

    // Stub for other tools — real wiring calls the MCP server / gateway
    return {
      toolResultId,
      result: { ok: true, tool: toolName, args, note: "stub result — replace with gateway call" },
    };
  }
}
