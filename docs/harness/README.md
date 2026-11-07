# Agent Harness for Lineage Foundry

This directory documents the harness that orchestrates deterministic lineage extraction and dataset certification.

## Principles
- Agents are clients (ADR-0012). They call MCP tools; they do not invent edges.
- The publish gate remains the source of lineage facts.
- The harness is a client of the existing gateway/MCP surface.
- Skills, plugins, harness, and Semantic Context Compiler are independently versioned.
- Dataplex is adapter zero — import what it already has; fill only the gaps.

## Layout
- `skills/bigquery-dataset-certification/SKILL.md` — procedural knowledge
- `skills/bigquery-dataset-certification/templates/report.md` — rich report template
- `contracts/harness/certification-report.schema.json` — report contract
- `services/context-compiler/` — model-independent context assembly
- `services/harness/` — runtime control plane + Dataplex import
- `plugins/lineage-governance/` — packaging

## How the harness respects the publish gate
1. Skill instructions explicitly forbid inventing edges.
2. Tool dispatch only calls the existing MCP tools.
3. `publish_edge` still requires a tool result id and deterministic method.
4. Policy engine can require explicit approval before any Collibra publish.
5. Exceptions are quarantined; only gate-accepted fragments become OpenLineage events.
6. Dataplex import is preferred (adapter zero); gaps are listed, not filled by invention.

## Adding a new skill
1. Create `skills/<name>/SKILL.md` with frontmatter and a clear procedure.
2. Register it in a plugin if needed.
3. The harness skill loader discovers it by name.
4. Update OKF if the skill changes architectural constraints.

See `skills/bigquery-dataset-certification/SKILL.md` for the reference implementation.
