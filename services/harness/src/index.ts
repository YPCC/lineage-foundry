/**
 * Harness skeleton.
 * Execution loop (LangGraph or equivalent) and full tool wiring come next.
 * This file establishes the control-plane boundary.
 */

import type { Harness, RunState, SkillLoader, ToolDispatch, PolicyEngine } from "./types";
import { contextCompiler } from "../../context-compiler/src";

export class LineageHarness implements Harness {
  constructor(
    private skillLoader: SkillLoader,
    private toolDispatch: ToolDispatch,
    private policy: PolicyEngine
  ) {}

  async start(goal: string, skillName = "bigquery-dataset-certification"): Promise<RunState> {
    const skill = await this.skillLoader.load(skillName);
    const compiled = await contextCompiler.compile({
      skillName,
      goal,
      availableSources: [], // populated by harness from OKF + prior results
      tokenBudget: 8000,
    });

    const run: RunState = {
      runId: crypto.randomUUID(),
      goal,
      skillName,
      status: "running",
      steps: [],
      toolResults: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // TODO: drive LangGraph (or equivalent) nodes that follow skill.instructions
    // and call this.toolDispatch for MCP tools. Policy checks before publish.
    return run;
  }

  async continue(runId: string): Promise<RunState> {
    throw new Error("Not implemented — skeleton");
  }

  async getReport(runId: string): Promise<unknown> {
    throw new Error("Not implemented — skeleton");
  }
}
