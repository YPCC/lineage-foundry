---
type: "Module"
title: "Engine (packages/engine)"
description: "Deterministic core: SQL parser, adapters, assembler, fixtures, publish gate, and self-checks."
resource: "https://github.com/YPCC/lineage-foundry/tree/main/packages/engine"
tags: [engine, parser, sql, adapters, fixtures, gate]
timestamp: "2026-10-25T20:00:00Z"
okf_version: "0.1"
---

# Engine Module

The deterministic heart of Lineage Foundry. All published facts originate here or from adapters that return the same fragment shape.

## Responsibility

- Parse BigQuery SQL (subset today).
- Run adapters for various sources (GCS, Data Fusion, Composer, Dataproc, HL7-FHIR, etc.).
- Assemble fragments, apply publish gate (confidence, evidence, cycles, status).
- Provide synthetic estate fixtures for demos and tests.
- Expose agent scenarios and MCP tool helpers.

## Key Exports (from index.ts)

- `runEstate`, `failedChecks`
- `parseBigQueryScript`
- `adaptStructureMap`
- `toIntermediate`
- `agentScenarios`, `MCP_TOOLS`, `publishEdge`
- Types: `EstateRun`, `Fragment`, `IntermediateObject`, `ScriptResult`, `AgentScenario`

## Key Files

- `sql.ts` — SQL parser rules (fail closed on dynamic/ambiguous).
- `adapters.ts` — Source adapters.
- `assembler.ts` — Fragment → intermediate → gate.
- `fixtures.ts` — Synthetic Clarity night estate.
- `agents.ts` — MCP tool implementations and scenarios.
- `fhir-map.ts` — StructureMap field edges.
- `run.ts` — Estate runner and checks.

## Relationships

Called by the [gateway](../modules/gateway.md). Agents reach it only through MCP tools. Changes to rules must keep `npm test` green and respect ADRs (especially 0002, 0003, 0009).

## Agent Guidance

To change a parser rule: edit `sql.ts` (or future SQLGlot service), add/update fixtures, run tests. Never let a model write an edge directly.
