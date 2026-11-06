import type { CompileRequest, CompiledContext, ContextCompiler } from "./types";

/**
 * Stub Semantic Context Compiler.
 * In production this would apply policy filters, temporal validity,
 * relevance ranking, and token budgeting.
 * The harness calls this; skills do not assemble context themselves.
 */
export class StubContextCompiler implements ContextCompiler {
  async compile(request: CompileRequest): Promise<CompiledContext> {
    const eligible = request.availableSources.filter(
      (s) => s.eligibility.policyAllowed && s.eligibility.temporallyValid
    );

    let used = 0;
    const selected: typeof eligible = [];
    const dropped: { id: string; reason: string }[] = [];

    for (const source of eligible) {
      if (used + source.eligibility.tokenEstimate <= request.tokenBudget) {
        selected.push(source);
        used += source.eligibility.tokenEstimate;
      } else {
        dropped.push({ id: source.id, reason: "token budget" });
      }
    }

    return {
      selected,
      dropped,
      totalTokens: used,
      summary: `Compiled ${selected.length} sources for skill ${request.skillName} (${used} tokens).`,
    };
  }
}

export const contextCompiler: ContextCompiler = new StubContextCompiler();
