# Requirements

These are the requirements for Lineage Foundry as it stands on 2026-11-15. The decisions that satisfy them are registered in [docs/adr](adr/README.md). The sample estate is synthetic and is not a production Clarity extract.

A **fragment** is one extractor result. An **exception** is a parser failure. A **lineage fact** is a fragment the publish gate accepted. Facts leave the system as OpenLineage 1.0 events.

## Functional requirements

### Capture

| ID | Requirement |
|---|---|
| FR-1 | Record a copy from Epic Clarity to a GCS object from a landing manifest. Clarity itself is a boundary. It is not parsed. |
| FR-2 | Record a Data Fusion pipeline from its JSON export when the source and sink plugins are supported, including column mapping declared by the pipeline. |
| FR-3 | Record a BigQuery load from a GCS object using the load job configuration, not by reading the Avro payload. |
| FR-4 | Record a Cloud Composer task that points at a SQL file. Parse that SQL. Do not treat the DAG as the SQL. |
| FR-5 | Parse static BigQuery scripts: `CREATE TABLE AS SELECT`, views, and `INSERT` of a `SELECT`, including CTEs, joins, and expressions such as `CASE`. |
| FR-6 | Resolve column lineage through CTEs to physical columns. `SELECT *` expands only when the catalog lists the columns. An ambiguous star is refused. |
| FR-7 | Read a stored procedure body. Publish only the static statements. `EXECUTE IMMEDIATE` and other dynamic SQL are quarantined. |
| FR-8 | Record a Dataproc job from the OpenLineage Spark producer when the runtime is ours. Otherwise read static Spark source. Never execute the submission. |
| FR-9 | Import lineage that the Dataplex Data Lineage API already has for BigQuery, Dataflow, Composer, Dataproc, and supported Data Fusion plugins. Do not redraw those edges. |
| FR-10 | Carry source and target as canonical URNs (`bigquery://project.dataset.table`, `gcs://bucket/object`, `external://epic-clarity/...`). Cross-project targets are flagged, not dropped. |

### Decide

| ID | Requirement |
|---|---|
| FR-11 | Every fragment names its extractor, artefact URI, and evidence note. A fragment with no evidence is not a fact. |
| FR-12 | The publish gate accepts only deterministic fragments at confidence 0.7 or above, with both an input and an output, and a review status other than `proposed`. |
| FR-13 | An exception stores a reason and optional hints. Hints are not edges and are drawn dashed in the workbench. |
| FR-14 | The same evidence produces the same run id, so a retry does not create a second fact. |
| FR-15 | A cycle in the table graph is detected and not published as a new fact. |
| FR-16 | Primary and foreign keys are proposed from the dictionary, parsed joins, and profiles. Nothing is certified automatically. |
| FR-17 | A change event (BigQuery job, GCS finalize, Composer DAG, Data Fusion pipeline, Dataproc job, FHIR StructureMap) selects adapters. It does not create an edge by itself. |
| FR-23 | An HL7 to FHIR StructureMap is read with the StructureDefinitions it names. A literal source element and target element, both declared, is a field edge. `copy` is identity. A named non-copy transform is an expression. |
| FR-24 | `evaluate`, FHIRPath, and an element missing from the StructureDefinition are exceptions. The mapping engine is not run. Chronicles to HL7, and ENF or INF to HL7, are not inferred from the map. |

### Expose

| ID | Requirement |
|---|---|
| FR-18 | The gateway is the only HTTP API. `GET /api/workbench` returns the estate, agent traces, and presets. `POST /api/parse` parses one script. `POST /mcp` serves the tool protocol. |
| FR-19 | The workbench shows the assessment, the estate, the graph, column lineage, gates, OpenLineage JSON, the agent traces, and a SQL box. The SQL box calls the gateway. |
| FR-20 | MCP tools are `parse_sql`, `parse_spark`, `parse_pipeline`, `query_lineage`, `propose_exception`, and `publish_edge`. An agent may only repeat a tool result. |
| FR-21 | `propose_exception` is callable only with an exception id from a parser, and this repository does not call a model. |
| FR-22 | `publish_edge` rejects a claim with no tool result id and rejects anything inferred. |
| FR-23 | Quality results are check records (id, dataset, rule, status, signal). Live scans are not in this release. The shape is fixed so a later quality service can return the same record. |
| FR-24 | OpenLineage complete events are the sink payload for Dataplex `processOpenLineageRunEvent` and for a Collibra Edge harvest. Collibra asset ids are not assigned here. |

## Non-functional requirements

| ID | Requirement |
|---|---|
| NFR-1 | Determinism. Given the same artefact and parser version, the fragment is the same. No sampling and no model on the success path. |
| NFR-2 | Fail closed. An empty parse, a Command node, dynamic SQL, an ambiguous star, or an unknown plugin produces an exception, not an empty success. |
| NFR-3 | No execution of submitted code. SQL is parsed. Spark and Python are not run to discover lineage. |
| NFR-4 | No patient data in the repository, in fixtures, in logs of the sample, or in a future model call. A model may receive routine text and catalog column names only. |
| NFR-5 | Evidence over assertion. Every published edge can be traced to an artefact URI and an extractor name. |
| NFR-6 | The workbench does not link the parser into the browser bundle. `npm run test:boundary` fails the build if it does. |
| NFR-7 | One contract. A parser that later moves to its own process, Python or Java, returns the same JSON the gateway returns today. |
| NFR-8 | Idempotent publication. Run ids are a hash of the evidence, so a Collibra or Dataplex retry dedupes. |
| NFR-9 | Least privilege later. Each adapter directory exists so it can take its own service account. Until then they run inside the gateway. |
| NFR-10 | The sample runs on Node 22 with `npm test` and `npm run dev`, with no GCP credentials and no network call to BigQuery. |
| NFR-11 | Operability of the real estate, when connected, depends on `JOBS_BY_PROJECT` retention (about 180 days) and on Data Access audit logs if older text is required. Aged-out query text cannot be reconstructed. |
| NFR-12 | Observability signals are specified in [observability.md](observability.md). No dashboard is built until its design is supplied. The signals must be computable from facts, exceptions, and gate decisions already stored. |
| NFR-13 | License is Apache-2.0. |

## In scope / delivered for this release

- **Dataplex adapter-zero path**: `services/harness/src/dataplex.ts` provides an import function that prefers existing Dataplex links and returns structured gaps. A live Data Lineage API client can replace the stub body. The certification graph calls it.
- **Python SQLGlot service**: present under `services/parser-sqlglot/` (dynamic SQL, temp tables, GCS parameters, schema inference, prerequisite checks). The TypeScript engine remains the contract and synthetic-estate stand-in.
- **Agent harness**: `services/harness/` orchestrates the `bigquery-dataset-certification` skill. It is a client of the MCP tools, enforces the publish gate, includes a `GcpAuthGuard`, and emits a structured certification report. See `docs/harness/README.md` and `services/harness/examples/certify-table.ts`.

## Still out of scope for this release

- A fully live Dataplex Data Lineage API client (the harness has the adapter-zero interface and stub; the real client is a drop-in replacement).
- The Java ZetaSQL fallback.
- Executing Composer, Data Fusion, or Dataproc jobs.
- Writing facts into Collibra or calling a Gemini model.
- Certifying primary or foreign keys.
- The observability dashboard.
- Reading Epic Clarity directly.

## Acceptance of the sample

`npm test` runs the engine checks and the MCP checks. The engine checks cover column resolution for the encounter mart, quarantine of the dynamic procedure, rejection of an ambiguous star, catalog expansion of `SELECT *`, no inferred fact in the published set, an OpenLineage column facet, cycle detection, and the rule that the change router never enables a model. The harness self-check (`npm test -w @lineage-foundry/harness`) proves invented edges are rejected and the certification graph completes.
