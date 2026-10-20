# Architecture

Evidence comes in. A known parser or adapter reads it. Failures are quarantined. The assembler dedupes, rejects cycles and low-confidence fragments, and emits an OpenLineage 1.0 event. That event is a lineage fact. Collibra and Dataplex are sinks for the fact, not the place it is decided.

```text
artefact → parser or adapter → fragment or exception
fragment → publish gate → lineage fact → OpenLineage event
exception → propose_exception (locked model slot) → still not a fact
```

The gateway is the only HTTP surface. Today it calls `packages/engine` in-process. `services/parser-sql` and the adapter directories are the seams where that call becomes a network call without a workbench change.

Native Dataplex lineage is adapter zero. This repository fills the gaps native lineage does not: dynamic procedures, custom plugins, static Spark, and GCS manifests. It does not redraw edges Dataplex already has.

Agents use `POST /mcp`. They are clients. Wrapping an agent as a second MCP server is allowed only if that server forwards these tools and does not answer lineage from model weights.

Requirements: [requirements.md](requirements.md). Decisions: [adr/README.md](adr/README.md). Diagrams: [architecture/README.md](architecture/README.md).
