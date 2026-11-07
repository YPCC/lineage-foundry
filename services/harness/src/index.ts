import type { Harness, RunState, SkillLoader, ToolDispatch, PolicyEngine } from "./types";
import { contextCompiler } from "../../context-compiler/src/index.ts";
import { CertificationGraph, certificationNodes } from "./graph.ts";
import { FileSkillLoader } from "./skill-loader.ts";
import { createToolDispatch, EngineToolDispatch, GatewayMcpToolDispatch } from "./tool-dispatch.ts";

export class AllowAllPolicy implements PolicyEngine {
  async check() {
    return { allowed: true, requiresApproval: false };
  }
}

export class LineageHarness implements Harness {
  private graph = new CertificationGraph(certificationNodes);
  private runs = new Map<string, RunState>();

  constructor(
    private skillLoader: SkillLoader = new FileSkillLoader(),
    private toolDispatch: ToolDispatch = createToolDispatch(),
    private policy: PolicyEngine = new AllowAllPolicy()
  ) {}

  async start(goal: string, skillName = "bigquery-dataset-certification"): Promise<RunState> {
    const skill = await this.skillLoader.load(skillName);
    await contextCompiler.compile({
      skillName,
      goal,
      availableSources: [{ id: "skill", kind: "skill", content: skill.instructions, provenance: {}, eligibility: { policyAllowed: true, temporallyValid: true, tokenEstimate: 500 } }],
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

    const finished = await this.graph.execute(run, this.toolDispatch, this.policy);
    this.runs.set(finished.runId, finished);
    return finished;
  }

  async continue(runId: string): Promise<RunState> {
    const run = this.runs.get(runId);
    if (!run) throw new Error(`unknown run ${runId}`);
    return run;
  }

  async getReport(runId: string): Promise<unknown> {
    const run = this.runs.get(runId);
    if (!run) throw new Error(`unknown run ${runId}`);
    return run.report ?? null;
  }
}

export { FileSkillLoader } from "./skill-loader.ts";
export { EngineToolDispatch, GatewayMcpToolDispatch, createToolDispatch } from "./tool-dispatch.ts";
export { CertificationGraph, certificationNodes } from "./graph.ts";
