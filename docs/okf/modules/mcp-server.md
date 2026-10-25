---
type: "Module"
title: "MCP Server"
description: "Tools that agents must call. publish_edge rejects invented edges."
resource: "https://github.com/YPCC/lineage-foundry/tree/main/agents/mcp-server"
tags: [mcp, tools, agents]
timestamp: "2026-10-25T20:00:00Z"
okf_version: "0.1"
---

# MCP Server

Implements the tool protocol for agents.

## Tools (from contracts/mcp/tools.json)

- `parse_sql`
- `parse_spark`
- `parse_pipeline`
- `query_lineage`
- `propose_exception` (only with exception id from a parser)
- `publish_edge` (rejects claims with no tool result id and rejects inferred output)

Rule: Agents are clients. The model is the last tool, and only after a parser returns an exception id.

## Relationships

Backed by engine helpers in [engine](engine.md). Exposed through the [gateway](gateway.md).
