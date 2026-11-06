/**
 * Harness control-plane interfaces.
 * The harness is a client of the existing gateway/MCP surface.
 * It never invents edges and never bypasses the publish gate.
 */

export interface RunState {
  runId: string;
  goal: string;
  skillName: string;
  status: "running" | "completed" | "failed" | "awaiting_approval";
  steps: StepRecord[];
  toolResults: Record<string, unknown>;
  report?: unknown;
  createdAt: string;
  updatedAt: string;
}

export interface StepRecord {
  name: string;
  status: "pending" | "success" | "failed" | "quarantined";
  toolResultId?: string;
  evidence?: string;
  error?: string;
}

export interface ToolDispatch {
  call(toolName: string, args: Record<string, unknown>): Promise<{ toolResultId: string; result: unknown }>;
}

export interface SkillLoader {
  load(name: string): Promise<{ instructions: string; metadata: Record<string, unknown> }>;
}

export interface PolicyEngine {
  check(action: string, context: RunState): Promise<{ allowed: boolean; requiresApproval: boolean; reason?: string }>;
}

export interface Harness {
  start(goal: string, skillName?: string): Promise<RunState>;
  continue(runId: string): Promise<RunState>;
  getReport(runId: string): Promise<unknown>;
}
