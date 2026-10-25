---
type: "Module"
title: "Workbench App"
description: "UI that visualizes the estate and graph. Must never import the engine."
resource: "https://github.com/YPCC/lineage-foundry/tree/main/apps/workbench"
tags: [workbench, ui, boundary]
timestamp: "2026-10-25T20:00:00Z"
okf_version: "0.1"
---

# Workbench

The interface. It shows assessment, sample estate, graph (solid = facts, dashed = hints), column lineage, OpenLineage JSON, and a SQL try box.

## Critical Boundary

It must not import `@lineage-foundry/engine`. Enforced by `npm run test:boundary`. It only talks to the gateway over HTTP.

## Relationships

Proxies to [gateway](gateway.md). Visualizes results of the publish gate from the [engine](engine.md).
