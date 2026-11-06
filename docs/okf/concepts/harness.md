---
type: "Concept"
title: "Agent Harness"
description: "Runtime control plane that orchestrates skills, context compilation, and MCP tool calls without inventing edges."
resource: "https://github.com/YPCC/lineage-foundry/tree/main/services/harness"
tags: [harness, agents, skills, mcp, publish-gate]
timestamp: "2026-11-06T00:00:00Z"
okf_version: "0.1"
---

# Agent Harness

The harness is the runtime that drives certification and lineage workflows. It is a client of the existing MCP tools and the publish gate.

## Key rules
- Agents remain clients (ADR-0012).
- The harness never invents edges.
- All publish actions go through `publish_edge`, which requires a tool result id.
- Skills live in `skills/` and are loaded by the SkillLoader.
- Context is assembled by the Semantic Context Compiler.

## Layout
- `skills/bigquery-dataset-certification/SKILL.md` — primary skill
- `services/harness/` — execution graph, skill loader, tool dispatch
- `services/context-compiler/` — context assembly
- `plugins/lineage-governance/` — packaging

Future agents should start with the OKF index, then this concept, then the skill file.
