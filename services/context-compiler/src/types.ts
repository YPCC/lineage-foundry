/**
 * Semantic Context Compiler — model-independent context assembly.
 * Selects, filters, prioritizes, and budgets context under shared governance rules.
 */

export interface ContextSource {
  id: string;
  kind: "okf" | "tool_result" | "schema" | "policy" | "memory" | "skill";
  content: string;
  provenance: {
    uri?: string;
    extractor?: string;
    timestamp?: string;
    confidence?: number;
  };
  eligibility: {
    policyAllowed: boolean;
    temporallyValid: boolean;
    tokenEstimate: number;
  };
}

export interface CompileRequest {
  skillName: string;
  goal: string;
  availableSources: ContextSource[];
  tokenBudget: number;
  policies?: string[];
}

export interface CompiledContext {
  selected: ContextSource[];
  dropped: { id: string; reason: string }[];
  totalTokens: number;
  summary: string;
}

export interface ContextCompiler {
  compile(request: CompileRequest): Promise<CompiledContext>;
}
