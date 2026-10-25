---
type: "Tech Stack"
title: "Lineage Foundry Tech Stack"
description: "TypeScript monorepo on Node 22 with workspaces. Deterministic parsers today; SQLGlot/ZetaSQL later."
resource: "https://github.com/YPCC/lineage-foundry/blob/main/package.json"
tags: [typescript, node, monorepo, mcp, openlineage]
timestamp: "2026-10-25T20:00:00Z"
okf_version: "0.1"
---

# Tech Stack

- **Runtime**: Node.js ≥ 22, TypeScript ~5.8, ESM.
- **Monorepo**: npm workspaces (`packages/*`, `services/*`, `apps/*`, `agents/*`).
- **Core**: `@lineage-foundry/engine` — custom SQL subset parser (stand-in for SQLGlot), adapters, assembler, fixtures, self-checks.
- **Gateway**: `@lineage-foundry/gateway` — HTTP server exposing `/api` and `/mcp`.
- **MCP**: `@lineage-foundry/mcp-server` — tools/list + tools/call.
- **UI**: `@lineage-foundry/workbench` — Vite + React (or similar), proxies to gateway. Boundary test enforces no engine import.
- **Contracts**: JSON Schema for fact/fragment/exception, OpenAPI for gateway, MCP tools.json, OpenLineage notes.
- **CI**: Simple GitHub Actions workflow (`ci.yml`).

## Key Libraries / Patterns

- No heavy external parser yet (SQL subset in `packages/engine/src/sql.ts`).
- OpenLineage 1.0 as output event format.
- MCP JSON-RPC for agent tools.
- Synthetic fixtures only (no real Clarity data).

## Future Seams

- Python SQLGlot service and Java ZetaSQL behind the same response shape (ADR-0003).
- Per-adapter service accounts and processes (ADR-0011).
- Live Dataplex client, Collibra writes, model calls on exception path only.
