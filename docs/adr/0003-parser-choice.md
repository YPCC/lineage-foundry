# ADR-0003: Parsers for BigQuery SQL

- Status: Accepted
- Date: 2026-10-19

## Context

BigQuery scripts, Composer SQL files, and the static parts of stored procedures all need column lineage. Several parsers understand GoogleSQL to different degrees. Procedural SQL (`DECLARE`, `BEGIN`, `EXECUTE IMMEDIATE`) is the case that silently returns nothing in more than one of them.

The code in `packages/engine/src/sql.ts` is a subset used to prove the contract. It is not the production parser.

## Decision

| Order | Parser | Role |
|---|---|---|
| 1 | [SQLGlot](https://github.com/tobymao/sqlglot) `lineage()`, dialect `bigquery` | Default. Python. Column lineage for static scripts. |
| 2 | ZetaSQL | Used when SQLGlot returns a Command node, or to split a procedure into statements before the rest is quarantined. Official APIs are C++ and Java. |
| 3 | The TypeScript subset in this repo | Stands in until `services/parser-sql` exists. Same response shape. Deleted once SQLGlot passes the fixture scripts. |

`JOBS_BY_PROJECT` is evidence, not a parser. It supplies query text, destination, referenced tables, and the service account. It does not compute column lineage. Retention is about 180 days.

A Command node, an empty statement list, or a parse that resolves no columns is a failure. It is quarantined. It is not published as a successful job with zero edges.

## Consequences

`services/parser-sql` will be a Python process. The gateway calls it. The workbench does not. ZetaSQL is a second process, not a library inside the Python service, and only for the Command fallback.

The subset will drift from GoogleSQL. That is acceptable only while the fixture tests define the contract the Python parser must meet.

## Alternatives considered

- ZetaSQL as the only parser. Rejected as the default. The operational cost is higher, and SQLGlot already covers the static scripts we publish.
- `sqlparse` or regex-only parsing for production. Rejected. Fine for a quarantine scan that looks for `EXECUTE IMMEDIATE`. Not acceptable for column lineage.
- DataHub's retired SQL parser fork. Rejected. Mainline SQLGlot absorbed that work.
