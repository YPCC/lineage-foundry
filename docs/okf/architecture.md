---
type: "Architecture"
title: "Lineage Foundry Architecture"
description: "Evidence → parser/adapter → fragment/exception → publish gate → lineage fact → OpenLineage. Agents are clients of the tools."
resource: "https://github.com/YPCC/lineage-foundry/blob/main/docs/architecture.md"
tags: [architecture, c4, deterministic, publish-gate, openlineage]
timestamp: "2026-10-25T20:00:00Z"
okf_version: "0.1"
---

# Architecture

Evidence comes in. A known parser or adapter reads it. Failures are quarantined. The assembler dedupes, rejects cycles and low-confidence fragments, and emits an OpenLineage 1.0 event. That event is a lineage fact. Collibra and Dataplex are sinks for the fact, not the place it is decided.

```text
artefact → parser or adapter → fragment or exception
fragment → publish gate → lineage fact → OpenLineage event
exception → propose_exception (locked model slot) → still not a fact
```

## Key Flows

1. **Capture**: Landing manifests, Data Fusion JSON, BQ load configs, Composer SQL tasks, static scripts, Spark producers, Dataplex import, HL7 StructureMap.
2. **Decide**: Publish gate requires evidence, confidence ≥ 0.7, input+output, non-proposed status. Cycles rejected. Dynamic SQL quarantined.
3. **Expose**: Gateway only HTTP surface. MCP tools. Workbench for visualization. OpenLineage as sink payload.

## Service Boundaries

- Gateway is the sole HTTP API today (calls engine in-process).
- `services/parser-sql`, `services/adapter-*` are the seams for future process boundaries (same JSON contract).
- Agents never become the source of edges. Wrapping MCP is allowed only if it forwards tools.

## Diagrams

C4 diagrams exist in `docs/architecture/` (context, containers, gateway components, GCP deployment). See those files for visual detail.

## Relationships

- Core logic lives in [modules/engine](modules/engine.md).
- Exposed via [modules/gateway](modules/gateway.md) and [modules/mcp-server](modules/mcp-server.md).
- Constrained by decisions in [docs/adrs-summary](docs/adrs-summary.md).
