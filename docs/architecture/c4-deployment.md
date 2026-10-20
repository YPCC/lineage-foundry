# Deployment — Google Cloud Platform

Production target. Google Cloud Platform, region `us-central1`, is the only place Lineage Foundry runs. The editable diagram is [c4-deployment-gcp.drawio](c4-deployment-gcp.drawio).

Epic Clarity and Collibra are outside that platform. They appear because the solution exchanges files with them, not because we host them.

Orange, dashed boxes are decisions from the ADRs that are not deployed. There is no model service in this deployment.

```mermaid
C4Deployment
  title Deployment — production, Google Cloud Platform us-central1

  Deployment_Node(browser, "Steward browser", "Chrome or equivalent") {
    Container(spa, "Workbench SPA", "React", "Loaded over HTTPS")
  }

  Deployment_Node(gcp, "Google Cloud Platform", "us-central1") {
    Deployment_Node(run, "Cloud Run", "Lineage Foundry runtime") {
      Container(gateway, "Gateway", "Node.js", "API, MCP, adapters, SQL subset, publish gate")
      Container(parsers, "parser-sql and parser-spark", "Python", "Planned. SQLGlot and a static Spark scan.")
    }
    Deployment_Node(topic, "Pub/Sub", "lineage.change") {
      ContainerQueue(changes, "lineage.change", "Pub/Sub", "Planned. One topic, not a bus.")
    }
    Deployment_Node(store, "Fact bucket", "Cloud Storage") {
      ContainerDb(facts, "OpenLineage objects", "JSON", "Replay without re-extraction")
    }
    Deployment_Node(estate, "Observed clinical projects", "Same platform, read only") {
      ContainerDb(landing, "Landing bucket", "Cloud Storage", "Clarity drops")
      ContainerDb(bq, "BigQuery", "GoogleSQL", "Scripts, procedures, loads")
      Container(composer, "Cloud Composer", "Airflow", "DAGs")
      Container(fusion, "Data Fusion", "CDAP", "Pipeline exports")
      Container(spark, "Dataproc", "Spark", "Jobs")
      Container(dataplex, "Dataplex", "Data Lineage API", "Adapter zero")
    }
  }

  Rel(spa, gateway, "Calls the API", "HTTPS")
  Rel(gateway, landing, "Reads manifests", "JSON")
  Rel(gateway, bq, "Reads job text and routines", "BigQuery API")
  Rel(gateway, dataplex, "Imports links", "Data Lineage API")
  Rel(gateway, facts, "Writes events", "JSON")
  Rel(changes, gateway, "Wakes the router", "Pub/Sub")
```

The clinical projects are on GCP, and this repository does not deploy them. It only reads them. Collibra, outside GCP, harvests the fact bucket. Clarity, outside GCP, writes the landing bucket.
