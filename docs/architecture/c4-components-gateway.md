# Gateway — components

What sits inside the one container that runs today. For developers changing a parser or an adapter. The editable diagram is [c4-components-gateway.drawio](c4-components-gateway.drawio).

```mermaid
C4Component
  title Components — Gateway

  Container_Boundary(gateway, "Gateway") {
    Component(api, "HTTP API", "Hono", "/api/workbench and /api/parse")
    Component(mcp, "MCP host", "JSON-RPC", "tools/list and tools/call")
    Component(router, "Change router", "TypeScript", "Selects an adapter. Model flag off.")
    Component(gcs, "GCS adapter", "Manifest", "Clarity drop to object")
    Component(fusion, "Fusion adapter", "Pipeline JSON", "Supported plugins")
    Component(load, "Load adapter", "Job configuration", "GCS to BigQuery")
    Component(composer, "Composer adapter", "DAG", "Task to a SQL file")
    Component(spark, "Dataproc adapter", "OpenLineage or static source", "Does not execute the job")
    Component(sql, "SQL parser", "Subset, stand-in for SQLGlot", "Static scripts only")
    Component(scan, "Procedure scan", "Text scan", "EXECUTE IMMEDIATE fails closed")
    Component(gate, "Publish gate", "Assembler", "Rejects inferred and unevidenced fragments")
    Component(ol, "OpenLineage writer", "Spec 1.0", "Stable run ids")
  }

  Container_Ext(dataplex, "Dataplex", "Data Lineage API", "Import. Do not redraw.")
  ContainerDb(facts, "Fact bucket", "Cloud Storage", "OpenLineage objects")

  Rel(api, sql, "Parses on request", "JSON")
  Rel(mcp, sql, "Calls parse_sql", "JSON-RPC")
  Rel(mcp, gate, "Calls publish_edge", "JSON-RPC")
  Rel(router, gcs, "Routes a matching change")
  Rel(sql, scan, "Sends dynamic SQL")
  Rel(sql, gate, "Submits static fragments")
  Rel(gcs, gate, "Submits fragments")
  Rel(gate, ol, "Passes accepted facts only")
  Rel(ol, facts, "Writes events", "JSON")
  Rel(gate, dataplex, "Leaves imported links untouched")
```

The Draw.io file also shows the Fusion, load, Composer, and Dataproc adapters handing fragments to the gate. A hint from the procedure scan is not an edge and cannot pass `publish_edge`.
