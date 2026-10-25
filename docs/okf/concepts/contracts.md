---
type: "Concept"
title: "Contracts"
description: "JSON schemas, OpenAPI, MCP tools, and OpenLineage event shape."
resource: "https://github.com/YPCC/lineage-foundry/tree/main/contracts"
tags: [contracts, schema, openapi, mcp, openlineage]
timestamp: "2026-10-25T20:00:00Z"
okf_version: "0.1"
---

# Contracts

Single source of truth for payloads.

- `fact.schema.json`, `fragment.schema.json`, `exception.schema.json`
- `openapi/gateway.yaml` — HTTP surface
- `mcp/tools.json` — agent tools and the rule that publish_edge rejects invented edges
- `openlineage/` — notes on the event format used as the sink payload

Any new service process must speak these contracts. The workbench learns no private payloads.
