---
type: "Module"
title: "Engine (packages/engine)"
description: "Deterministic core: SQL parser, Data Fusion pipeline parser, adapters, assembler, fixtures, publish gate, and self-checks."
resource: "https://github.com/YPCC/lineage-foundry/tree/main/packages/engine"
tags: [engine, parser, sql, datafusion, adapters, fixtures, gate]
timestamp: "2026-10-28T04:40:00Z"
okf_version: "0.1"
---

# Engine Module

The deterministic heart of Lineage Foundry. All published facts originate here or from adapters that return the same fragment shape.

## Responsibility

- Parse BigQuery SQL (subset today).
- Parse Data Fusion pipeline JSON exports into fragments or exceptions (supported GCS → BigQuery with explicit schema; Wrangler recipes yield column mappings; macros and custom plugins fail closed).
- Run adapters for various sources (GCS, Data Fusion, Composer, Dataproc, HL7-FHIR, etc.).
- Assemble fragments, apply publish gate (confidence, evidence, cycles, status).
- Provide synthetic estate fixtures for demos and tests.
- Expose agent scenarios and MCP tool helpers.

## Key Exports (from index.ts)

- `runEstate`, `failedChecks`
- `parseBigQueryScript`
- `parseDataFusionPipeline` (Data Fusion JSON → fragments/exceptions, including Wrangler column lineage)
- `adaptStructureMap`
- `toIntermediate`
- `agentScenarios`, `MCP_TOOLS`, `publishEdge`
- Types: `EstateRun`, `Fragment`, `IntermediateObject`, `ScriptResult`, `AgentScenario`

## Key Files

- `sql.ts` — SQL parser rules (fail closed on dynamic/ambiguous).
- `datafusion.ts` — Data Fusion pipeline JSON parser (supported plugins + Wrangler recipes with concrete directives → fragment with identity/expression columns; macros, Argument Setter, custom plugins → exception).
- `adapters.ts` — Source adapters (estate extraction currently uses fixtures; will call the Data Fusion parser).
- `assembler.ts` — Fragment → intermediate → gate.
- `fixtures.ts` — Synthetic Clarity night estate.
- `agents.ts` — MCP tool implementations and scenarios (`parse_pipeline` wires to the Data Fusion parser).
- `fhir-map.ts` — StructureMap field edges.
- `run.ts` — Estate runner and checks.

## Data Fusion parser contract

Input: pipeline JSON export + artefact URI.

- Supported: GCS (or equivalent) batchsource + BigQuery batchsink with concrete `path`, `dataset`, `table`, and schema fields → deterministic `Fragment` (extractor `datafusion`, operation `LOAD`, identity columns from schema, confidence ≥ 0.95).
- Wrangler enrichments: concrete recipes (`set-column`, `rename`, known parse/filter directives) produce additional `ColumnMapping` entries with `transformation: "expression"` or identity renames. Recipe notes appear in the fragment `transformation` and `evidenceNote`.
- Fail closed: unresolved macros (`${…}`) in properties or recipes, Cloud Storage Argument Setter (runtime params from GCS JSON), custom/unknown plugins, missing sink, or non-concrete URNs → `ExceptionItem`.
- Prefer Dataplex import (adapter zero) when the link already exists. See ADR-0004 and ADR-0007.

Agents call the `parse_pipeline` MCP tool; they do not invent edges.

## Relationships

Called by the [gateway](../modules/gateway.md). Agents reach it only through MCP tools. Changes to rules must keep `npm test` green and respect ADRs (especially 0002, 0003, 0004, 0007, 0009, 0012).

## Agent Guidance

To change a parser rule: edit `sql.ts` or `datafusion.ts` (or future SQLGlot service), add/update fixtures and tests, run tests. Never let a model write an edge directly. After material changes, update this OKF concept.
