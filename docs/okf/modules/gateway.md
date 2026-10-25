---
type: "Module"
title: "Gateway Service"
description: "The only HTTP surface. Proxies workbench and serves /api and /mcp."
resource: "https://github.com/YPCC/lineage-foundry/tree/main/services/gateway"
tags: [gateway, http, api, mcp]
timestamp: "2026-10-25T20:00:00Z"
okf_version: "0.1"
---

# Gateway

Sole HTTP API. Today it calls the engine in-process. Future parser/adapter processes will be called over the network behind the same contracts.

## Endpoints

- `GET /api/health`
- `POST /api/parse` — parse one SQL script
- `GET /api/workbench` — estate, traces, presets
- `POST /mcp` — JSON-RPC MCP tools

Workbench proxies `/api` and `/mcp` to this process.

## Relationships

Depends on [engine](engine.md). Serves [mcp-server](mcp-server.md) tools. Constrained by service-boundary ADR.
