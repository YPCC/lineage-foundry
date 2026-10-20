# ADR-0005: Source to target identity

- Status: Accepted
- Date: 2026-10-19

## Context

The same table is a Clarity name, a GCS object, a BigQuery table id, a Dataplex entry, and a Collibra asset. Joining those strings with a formatter at each adapter produces silent forks in the graph.

## Decision

Adapters emit canonical URNs. The assembler never sees a raw table id.

| System | URN |
|---|---|
| Epic Clarity | `external://epic-clarity/{TABLE}` |
| GCS object | `gcs://{bucket}/{object}` |
| BigQuery table | `bigquery://{project}.{dataset}.{table}` |
| BigQuery column | the table URN plus the column name on the fragment |

A fragment has at least one input URN and one output URN. Column mappings name physical inputs (`table`, `column`), the output column, the expression text, and whether the transformation is `identity` or `expression`. Joins are equality pairs, not a second edge type. A join may support a key proposal. It is not itself a lineage fact.

The source-to-target map for the estate we are building is:

| Hop | Source | Target | Evidence | Parser or adapter |
|---|---|---|---|---|
| Extract | `external://epic-clarity/...` | `gcs://...` | Landing manifest | GCS staging. Clarity is not parsed. |
| Fusion load | `gcs://...` | `bigquery://...` | Data Fusion pipeline JSON | Supported source and sink plugins. |
| Load job | `gcs://...` | `bigquery://...` | BigQuery load configuration | Load job adapter. The file is not opened. |
| Composer SQL | upstream table URNs | `bigquery://...` mart | DAG task plus the SQL file | DAG shape, then the SQL parser. |
| BigQuery script | tables in the `FROM` and joins | destination table | Query text from the file or `JOBS_BY_PROJECT` | SQL parser. |
| Procedure, static | same as a script | destination of the static statement | Routine body | SQL parser, after the dynamic parts are removed. |
| Procedure, dynamic | none published | none published | `EXECUTE IMMEDIATE` and concatenated strings | Quarantine. Hints only. |
| Dataproc | tables or objects the job reads | tables the job writes | OpenLineage event, or static source | Spark producer, else static scan. |
| Dataplex import | the link's source | the link's target | Data Lineage API | Import. Do not recompute. |

Cross-project targets, such as a Dataproc job in `clinical-prod` writing `clinical-fin`, stay on the fragment and are flagged. They are not rewritten into one project.

Collibra full names and Dataplex entry names are sink mappings. They are not the identity of the fact.

## Consequences

Every new adapter must add URNs, not display names. A table that cannot be made into a three-part BigQuery name is an exception, not a best-effort string.

## Alternatives considered

Use the Collibra full name as the canonical id. Rejected. The fact would depend on a sink that is not yet mapped, and two catalogs would force two ids.
