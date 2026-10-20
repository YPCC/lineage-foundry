# Lineage Foundry — containers

Deployable units. For engineers. The editable diagram is [c4-containers.drawio](c4-containers.drawio).

The SQL parser, the adapters, and the assembler are not containers. They run inside the gateway. `parser-sql` becomes a container only when it moves to Python, which the deployment diagram shows as planned.

```mermaid
C4Container
  title Containers — Lineage Foundry

  Person(steward, "Data steward", "Opens the workbench")

  System_Ext(epic, "Epic Clarity", "Not parsed")
  System_Ext(dataplex, "Dataplex", "Data Lineage API")
  System_Ext(collibra, "Collibra", "Edge harvests files")

  Container_Boundary(foundry, "Lineage Foundry") {
    Container(workbench, "Workbench", "Vite, React", "Inspects facts. Does not parse.")
    Container(gateway, "Gateway", "Node.js, Hono", "API, MCP, in-process engine and publish gate")
    ContainerDb(facts, "Fact bucket", "Cloud Storage", "OpenLineage events, idempotent")
  }

  Container_Ext(gcs, "Landing bucket", "Cloud Storage", "Clarity drops and manifests")
  Container_Ext(bq, "BigQuery", "GoogleSQL", "Scripts, procedures, and load jobs")
  Container_Ext(composer, "Cloud Composer", "Airflow", "DAGs and SQL files")
  Container_Ext(fusion, "Data Fusion", "Pipeline JSON", "Supported plugins only")
  Container_Ext(dataproc, "Dataproc", "Spark", "OpenLineage event or static source")

  Rel(steward, workbench, "Opens the workbench", "HTTPS")
  Rel(workbench, gateway, "Calls /api and /mcp", "JSON/HTTPS")
  Rel(gateway, facts, "Writes complete events", "JSON")
  Rel(epic, gcs, "Drops the nightly extract", "Avro")
  Rel(gateway, gcs, "Reads manifests", "JSON")
  Rel(gateway, bq, "Reads job text and routine bodies", "BigQuery API")
  Rel(gateway, composer, "Reads tasks and SQL files", "Airflow export")
  Rel(gateway, fusion, "Reads pipeline exports", "JSON")
  Rel(gateway, dataproc, "Reads OpenLineage or static source", "OpenLineage or file")
  Rel(gateway, dataplex, "Imports links, then publishes gaps", "Data Lineage API")
  Rel(collibra, facts, "Harvests OpenLineage files", "GCS")
```

No load balancer, instance count, or region on this diagram. That is the deployment diagram.
