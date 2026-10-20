# Lineage Foundry — system context

Who talks to the system, and which systems sit outside it. For everyone.

The editable diagram is [c4-context.drawio](c4-context.drawio).

```mermaid
C4Context
  title System context — Lineage Foundry

  Person(steward, "Data steward", "Reviews gaps and asks where a column came from")
  Person(author, "Pipeline author", "Changes jobs and SQL")

  System(foundry, "Lineage Foundry", "Publishes only evidenced lineage facts")

  System_Ext(epic, "Epic Clarity", "Clinical source, outside GCP")
  System_Ext(estate, "Clinical data estate", "GCS, BigQuery, Composer, Fusion, Dataproc")
  System_Ext(dataplex, "Dataplex", "Data Lineage API, adapter zero")
  System_Ext(collibra, "Collibra", "Catalog sink, not the decider")

  Rel(steward, foundry, "Reviews quarantine and asks questions", "HTTPS")
  Rel(author, estate, "Changes SQL, DAGs, pipelines, and Spark")
  Rel(epic, estate, "Sends the nightly extract")
  Rel(foundry, estate, "Reads manifests, SQL, pipeline JSON, and Spark source")
  Rel(estate, foundry, "Signals a job, a drop, or a pipeline change")
  Rel(foundry, dataplex, "Imports links Dataplex already has")
  Rel(foundry, collibra, "Offers OpenLineage facts for an Edge harvest")
```

Foundry does not parse Clarity. It does not call a model in order to publish. Dataplex is both a source of existing links and a sink for facts we had to compute ourselves. The Draw.io file shows those two Dataplex arrows separately.

Out of scope here: containers, GCP products, and the publish gate. Those are the next diagrams.
