# ADR-0004: Dataplex is adapter zero

- Status: Accepted
- Date: 2026-10-19

## Context

Google already records lineage for BigQuery (including column lineage, with limits), and for Dataflow, Cloud Composer, Dataproc, and Data Fusion plugins that touch BigQuery. Dataplex also accepts OpenLineage run events through `processOpenLineageRunEvent`. Re-parsing those paths duplicates Google's graph and will disagree with it.

## Decision

The Dataplex Data Lineage API is adapter zero. Where it has a link, we import it and do not draw our own. This repository writes lineage only for the gaps:

- GCS landing manifests, because Clarity never enters Dataplex
- Data Fusion plugins Dataplex does not draw, including custom plugins and unresolved macros
- Static Spark and notebooks that did not emit OpenLineage
- Stored procedures and dynamic SQL
- Column expressions Dataplex dropped
- Historical jobs whose query text is still in `JOBS_BY_PROJECT` but not in the lineage API

Imported links and locally parsed fragments meet in the assembler as the same URN. They are not stored as two graphs.

Dataplex is also a sink. Facts we do produce are emitted as OpenLineage so Dataplex can ingest them. We do not invent a private lineage format for that hop.

## Consequences

The first production adapter to build, after the SQL parser, is a Dataplex reader, not another SQL parser. Column-level gaps have to be detected by comparing imported links with parsed scripts, not by assuming Dataplex is empty.

Dataplex lineage can lag job completion. A missing link is not proof that the job has no lineage. The importer records the read time.

## Alternatives considered

Ignore Dataplex and parse every job. Rejected. It throws away column lineage Google already computed, and it will fight the console UI people already trust.

Use Dataplex as the only source. Rejected. It does not see Clarity drops, dynamic procedures, or custom code that never called a supported integration.
