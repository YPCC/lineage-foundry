# Working in this repository

The publish gate is the source of a lineage fact. A change that lets a model, an agent, or an empty parse write an edge is a defect.

- Call a parser or adapter first. SQLGlot (Python) and ZetaSQL (Java) replace `packages/engine/src/sql.ts` behind the same response shape. They do not get a second contract.
- The Data Fusion parser (`packages/engine/src/datafusion.ts`) reads the pipeline JSON export. Supported GCS → BigQuery with an explicit schema produces a deterministic fragment. Unresolved macros, Cloud Storage Argument Setter, custom plugins, and missing sinks produce exceptions. Do not execute the pipeline. Logs are only a fallback hint → exception.
- If Dataplex already has the link, import it (adapter zero) and do not re-parse. See ADR-0004 and ADR-0007.
- `EXECUTE IMMEDIATE`, an ambiguous `SELECT *`, and an unqualified table name fail closed. A hint is not an edge.
- Do not execute Spark, Python, or SQL to discover lineage.
- Do not send query results or patient values to a model. The model slot receives routine text and catalog column names, and its output stays `proposed`.
- The workbench calls the gateway. It does not import `@lineage-foundry/engine`. `npm run test:boundary` enforces that.
- New service processes go under `services/` and speak `contracts/`. Do not add a private payload the workbench has to learn.
- Fixtures stay synthetic. No real Clarity extracts in this repository.
