---
type: "Concept"
title: "Agent Workflow with OKF"
description: "How agents should discover and interact with Lineage Foundry using this OKF bundle instead of full source traversal."
resource: "https://github.com/YPCC/lineage-foundry"
tags: [agents, mcp, okf, workflow, onboarding]
timestamp: "2026-10-25T20:00:00Z"
okf_version: "0.1"
---

# Agent Workflow with OKF

This OKF bundle exists so that agents (and humans) can understand the repository's purpose, architecture, constraints, and extension points **without reading every source file**.

## Discovery Order for a New Agent

1. Read [overview](../overview.md) — principles and problem.
2. Read [architecture](../architecture.md) and [docs/adrs-summary](../docs/adrs-summary.md) — what is allowed.
3. Read [concepts/agent-workflow](agent-workflow.md) (this file) and [modules/mcp-server](../modules/mcp-server.md).
4. If implementing a change, read the relevant module concept (engine, gateway, etc.) then the source.

## Interacting with the Running System

- Start with `npm run dev`.
- Call `POST http://127.0.0.1:8787/mcp` with JSON-RPC.
- Tools: `parse_sql`, `parse_spark`, `parse_pipeline`, `query_lineage`, `propose_exception`, `publish_edge`.
- Rule: Agents are clients. `publish_edge` rejects claims with no tool result id and rejects inferred output.
- Model slot (`propose_exception`) only after a parser returns an exception id; output stays proposed.

## Building a New Feature

1. Decide if it is a new adapter, parser rule, or UI visualization.
2. Check ADRs — if a new system, add an ADR.
3. Implement in the appropriate place (`packages/engine` for rules, `services/adapter-*` for new sources).
4. Return fragments or exceptions; never write the graph yourself.
5. Keep the workbench boundary (no engine import).
6. Update fixtures and tests.
7. Update this OKF bundle (or let the updater action do it) so future agents see the change.

## Systematic OKF Usage

Agents should prefer loading the OKF concepts (especially overview, architecture, agent-workflow, and the module for the area being changed) over cloning and grepping the entire tree. The knowledge is versioned alongside the code and can be regenerated on PR.

See the delivery notes for the proposed GitHub Action that regenerates OKF on pull requests.
