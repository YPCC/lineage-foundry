# parser-sql

Not a separate process yet. The BigQuery subset in `packages/engine/src/sql.ts` answers `POST /api/parse` and the MCP tool `parse_sql`.

The production body of this directory is Python [SQLGlot](https://github.com/tobymao/sqlglot) with `dialect="bigquery"`, and Java ZetaSQL only when SQLGlot returns a Command node. Procedural GoogleSQL must fail closed the way `EXECUTE IMMEDIATE` already does. Do not publish an empty parse as success.

When this process exists, the gateway calls it. The workbench does not change, and the response stays the parse schema.
