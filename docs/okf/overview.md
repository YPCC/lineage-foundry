---
type: "Repository Overview"
title: "Lineage Foundry Overview"
description: "Deterministic lineage facts for a BigQuery clinical estate. Agents call tools; they do not invent edges."
resource: "https://github.com/YPCC/lineage-foundry"
tags: [lineage, bigquery, deterministic, mcp, agents, healthcare-data, typescript, monorepo]
timestamp: "2026-10-25T20:00:00Z"
okf_version: "0.1"
---

# Lineage Foundry Overview

Deterministic lineage for a BigQuery estate that starts in Epic Clarity and lands through GCS, Data Fusion, BigQuery load jobs, Cloud Composer, stored procedures, and Dataproc.

A **lineage fact** is an edge a parser or adapter produced and the publish gate accepted. Agents may call those tools. They do not invent edges. Dataplex is read first, where it already has the link. This repository covers the gaps.

## Purpose

Establish end-to-end, deterministic data lineage and enriched metadata (including proposed primary/foreign keys) for ~50 BigQuery datasets and 4,000+ tables originating from Epic Clarity. Output is a governed, auditable lineage graph for Collibra (Level 0/1 certification). Native Dataplex is adapter zero; custom adapters fill gaps.

## Core Principles (Agentic View)

- **Deterministic-first**: Parsers (SQLGlot stand-in today, SQLGlot/ZetaSQL later) and adapters produce fragments. Model calls only on explicit exception path, and output stays proposed.
- **Agents are clients**: Call `POST /mcp` tools (`parse_sql`, `query_lineage`, etc.). `publish_edge` rejects anything without a tool result id.
- **Publish gate is source of truth**: Fragments → gate → facts → OpenLineage events. Exceptions are quarantined (dashed lines in UI).
- **Fail closed**: Dynamic SQL (`EXECUTE IMMEDIATE`), ambiguous `SELECT *`, unknown plugins → exception, never empty success or invented edge.
- **No patient data**: Fixtures are synthetic. Model receives only routine text and catalog column names.

## Quick Start

```bash
git clone https://github.com/YPCC/lineage-foundry.git
cd lineage-foundry
npm install
npm test
npm run dev
```

Workbench: http://127.0.0.1:5173 · Gateway: http://127.0.0.1:8787

## Repository Map (for agents)

| Path | Responsibility | Agent action |
|---|---|---|
| `packages/engine` | Deterministic parsers, adapters, assembler, fixtures, gate | Start here to change rules |
| `services/gateway` | HTTP API (only surface) | Proxy target |
| `agents/mcp-server` | MCP tool protocol | Call tools/list and tools/call |
| `apps/workbench` | UI (must not import engine) | Observe only |
| `contracts/` | JSON schemas, OpenAPI, MCP tools | Contract of record |
| `docs/adr/` | Decisions that constrain changes | Read before extending |
| `services/*` | Named boundaries (mostly not processes yet) | Future adapter processes |

See [architecture](architecture.md) and [concepts/agent-workflow](concepts/agent-workflow.md).
