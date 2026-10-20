# ADR-0008: BigQuery scripts

- Status: Accepted
- Date: 2026-10-19

## Context

Marts are built with scripts: multi-statement SQL, CTEs, joins, and expressions. The text may live in a file a Composer task runs, or only in `JOBS_BY_PROJECT` after the job completed. A script can also be a view or an `INSERT`.

## Decision

Static scripts are the SQL parser's job ([ADR-0003](0003-parser-choice.md)).

- `CREATE TABLE AS SELECT`, `CREATE VIEW`, and `INSERT … SELECT` produce a fragment. The target is the destination table. The inputs are the physical tables after CTE expansion.
- A `CASE` or other expression is an `expression` column mapping. It is not an identity and it is not a guess.
- `SELECT *` expands only from the catalog supplied to the parser. Without a catalog it is an exception.
- Unqualified table names are an exception. The catalog is not used to guess a dataset.
- Multi-statement scripts are split. Each static statement is a fragment. A statement the parser does not recognise is an exception and does not void the statements it did parse, unless the unparsed statement is dynamic SQL ([ADR-0009](0009-procedures-and-dynamic-sql.md)).

The text comes from the SQL file when we have it, and from `JOBS_BY_PROJECT.query` when we do not. The job row also supplies the destination table, referenced tables, and the service account. Those are evidence fields on the fragment. They do not replace column parsing.

A completed BigQuery job event selects this adapter. It does not itself assert source and target.

## Consequences

Scripts that only exist inside `EXECUTE IMMEDIATE` strings are out of scope for this record. They are handled as dynamic SQL.

The TypeScript subset does not implement all of GoogleSQL. Production acceptance is the SQLGlot result on the same fixtures, not parity with the subset.

## Alternatives considered

Trust `referenced_tables` on the job as column lineage. Rejected. That is table-level, it includes tables that were only probed, and it misses expressions.

Use the dry-run API as the parser. Rejected as the primary method. It costs a job, it needs permission to compile, and it still does not return column expressions.
