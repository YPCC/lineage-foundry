# ADR-0007: Data Fusion

- Status: Accepted
- Date: 2026-10-19

## Context

Data Fusion pipelines are the main path from Clarity landing objects into BigQuery raw tables. The pipeline export is JSON: plugins, schemas, and connections. Supported plugins name their source and sink. Custom plugins and macros do not. Dataplex draws Fusion lineage when a BigQuery entity is connected, and does not draw the rest.

## Decision

Parse the pipeline JSON. A supported source plugin and a supported sink plugin, with an explicit schema mapping, are a deterministic fragment from the GCS URN to the BigQuery URN. Column mappings come from that schema, not from a sample of the Avro file.

If Dataplex already has the link, import it and do not parse a second copy ([ADR-0004](0004-dataplex-adapter-zero.md)).

Custom plugins, unresolved macros, and a pipeline with no sink are exceptions. The change router treats `datafusion.pipeline.updated` as a signal to re-read the export.

## Consequences

Lineage for Fusion is only as good as the export. A pipeline edited in the UI and never exported will not appear until the export or the Dataplex link exists.

The sample covers the GCS-to-BigQuery plugins used by the Clarity landing. Other plugins are added by name when we meet them, not by a generic "any plugin has a source field" rule.

## Alternatives considered

Run the pipeline in a preview app and capture the stages. Rejected. It executes the pipeline.

Scrape the Data Fusion log for table names. Rejected as a primary method. Logs are a fallback hint and go to the exception, not to the fact.
