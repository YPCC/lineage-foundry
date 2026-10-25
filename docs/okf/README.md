# Lineage Foundry OKF Knowledge Bundle

This is an Open Knowledge Format (OKF) bundle generated for the Lineage Foundry repository.

It is designed so that agents (and humans) can understand the codebase, its deterministic principles, architecture, constraints (ADRs), and extension points **without traversing the entire source tree**.

## How to use with agents

1. Load this bundle (or the copy in `docs/okf/` of the repository) into the agent's context or RAG store.
2. Prefer the concepts in `index.md` for navigation.
3. When the agent needs to implement a change, start with `concepts/agent-workflow.md` and the relevant module concept, then dive into source only for the specific files.
4. After significant changes, regenerate or update this bundle so future agents stay current.

See the root repository README for the agent-oriented usage guide.

Generated: 2026-10-25 from commit fafdafdbedc29045e9f056962b35039529e9ebf3.
