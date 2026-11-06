import type { RunState, ToolDispatch, PolicyEngine } from "./types";

export interface GraphNode {
  name: string;
  run(state: RunState, tools: ToolDispatch, policy: PolicyEngine): Promise<RunState>;
}

/**
 * Sequential graph runner (LangGraph-equivalent for the linear certification skill).
 * Nodes call tool-dispatch; they never invent edges.
 */
export class CertificationGraph {
  constructor(private nodes: GraphNode[]) {}

  async execute(state: RunState, tools: ToolDispatch, policy: PolicyEngine): Promise<RunState> {
    let current = state;
    for (const node of this.nodes) {
      current = await node.run(current, tools, policy);
      if (current.status === "failed" || current.status === "awaiting_approval") break;
    }
    if (current.status === "running") current.status = "completed";
    current.updatedAt = new Date().toISOString();
    return current;
  }
}

export const certificationNodes: GraphNode[] = [
  {
    name: "identify_target",
    async run(state) {
      state.steps.push({ name: "identify_target", status: "success", evidence: "target extracted from goal" });
      return state;
    },
  },
  {
    name: "inspect_schema",
    async run(state, tools) {
      const result = await tools.call("query_lineage", { column: "example_column" });
      state.toolResults[result.toolResultId] = result.result;
      state.steps.push({ name: "inspect_schema", status: "success", toolResultId: result.toolResultId });
      return state;
    },
  },
  {
    name: "trace_pipelines",
    async run(state, tools) {
      const result = await tools.call("parse_sql", { sql: "SELECT 1" });
      state.toolResults[result.toolResultId] = result.result;
      state.steps.push({ name: "trace_pipelines", status: "success", toolResultId: result.toolResultId });
      return state;
    },
  },
  {
    name: "assess_and_report",
    async run(state) {
      state.report = {
        goal: state.goal,
        steps: state.steps,
        note: "All edges must come from tool result ids. No invented lineage.",
      };
      state.steps.push({ name: "assess_and_report", status: "success" });
      return state;
    },
  },
];
