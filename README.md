# Lineage Foundry

Deterministic lineage for a BigQuery estate that starts in Epic Clarity and lands through GCS, Data Fusion, BigQuery load jobs, Cloud Composer, stored procedures, and Dataproc.

A **lineage fact** is an edge a parser or adapter produced and the publish gate accepted. Agents may call those tools. They do not invent edges. Dataplex is read first, where it already has the link. This repository covers the gaps.

Licensed under [Apache-2.0](LICENSE).

## Problem Statement

Establish **end-to-end, deterministic data lineage and enriched metadata** (including proposed primary/foreign keys) for a large clinical data estate of approximately 50 BigQuery datasets and 4,000+ tables. Data originates outside GCP in Epic Clarity, is staged into Cloud Storage, then transformed by heterogeneous pipelines (primarily Cloud Data Fusion, plus Cloud Composer/Airflow, Dataproc/Spark, Dataflow, BigQuery stored procedures and scripts, and custom Python). Parallel HL7 → FHIR (R4) paths exist, with selected resources landing in BigQuery (via Firestore or equivalent).

The output is a governed, auditable lineage graph and catalog in Collibra, enabling **Level 0** (lineage + metadata established and reviewed) and **Level 1** (data quality rules and profiles active) certified data assets. Native Google tooling (Dataplex / Knowledge Catalog Data Lineage API, OpenLineage ingestion) is used wherever it already provides complete, column-level evidence. Custom adapters fill the remaining gaps. The system must be reproducible, evidence-backed, and form the foundation for a multi-agent orchestrator that reacts to change events without inventing lineage.

Target delivery: foundational capability in ~4 weeks with a team of ~10 engineers, using AI assistants only for code generation and exception-path analysis (never for inventing edges).

### Key Challenges

- **External source boundary**: Epic Clarity itself is never parsed. Lineage begins at GCS landing manifests / drop artefacts. Cross-system identity (Clarity → GCS → BQ) must be canonicalised.
- **ETL discovery & reverse engineering**: There is no central registry of which Composer DAGs, Data Fusion pipelines, Dataproc jobs, BigQuery routines, or scripts produce which tables. Discovery relies on JOBS_BY_PROJECT, audit logs, pipeline JSON exports, DAG ASTs, and job history — all with retention limits (~180 days for query text).
- **Column-level lineage gaps in Dataplex**: Native column-level lineage exists for supported BigQuery SQL and certain Spark jobs, but is absent or incomplete for load jobs, routines, external tables, custom OpenLineage events (table-level only), jobs exceeding ~1,500 column links, nested STRUCT/JSON fields, and many Data Fusion custom plugins. Gaps must be detected and filled, not assumed empty.
- **Dynamic and opaque code**: Stored procedures containing `EXECUTE IMMEDIATE`, runtime string construction, custom Data Fusion plugins/macros, and non-static Spark/Python must fail closed or be quarantined. AI (Vertex AI Gemini) is permitted only on an explicit exception path, with evidence, confidence scoring, and human stewardship before any edge is certified.
- **Scale & multi-project complexity**: Cross-project references, alias resolution, cycle detection, URN normalisation (`bigquery://project.dataset.table`, `gcs://…`, `external://epic-clarity/…`), and historical backfill within log retention windows.
- **Integration & certification**: Reliable, idempotent delivery of OpenLineage events into Collibra (via Edge / Lineage Harvester or approved API) and synchronisation of Dataplex data-quality / profiling results. No automatic certification of inferred keys or low-confidence edges.
- **FHIR / HL7 paths**: StructureMap-based field lineage from HL7 to FHIR R4 resources, then into BigQuery, treated as additional adapters with the same fail-closed rules.
- **Determinism & auditability**: Every published edge carries provenance (artefact URI, extractor/parser version, timestamp, confidence, review status). Retries must not create duplicates. Production pipelines are never modified.
- **Operational constraints**: Least-privilege service accounts, secure gateway (Apigee X, mTLS/OAuth2), structured logging and OpenTelemetry, and quality gates before any event leaves the assembler.

The architecture is **deterministic-first and adapter-based**. SQLGlot (BigQuery dialect), AST/DAG parsers, pipeline JSON parsers, and Dataplex import are the primary evidence sources. The sample estate and workbench in this repository demonstrate the contract, gates, and synthetic Clarity night.

## Python SQLGlot dynamic lineage parser

A practical Python implementation for multi-statement scripts, stored procedures, temporary tables, GCS parameters, and multi-hop column lineage lives in [`services/parser-sqlglot/`](services/parser-sqlglot/).

It supports:
- CREATE TEMP table tracking with multi-hop resolution
- Parameter substitution from GCS JSON
- Live schema inference from BigQuery metadata (`roles/bigquery.metadataViewer`)
- Runtime capture of EXECUTE IMMEDIATE via INFORMATION_SCHEMA child jobs
- Prerequisite checks for required APIs and IAM roles

See the directory README and `check_bq_lineage_prereqs.py` for roles and verification steps. This is the production-oriented SQLGlot path referenced in the architecture; the TypeScript engine remains the contract and synthetic-estate stand-in.

## Data Fusion pipeline parser

Cloud Data Fusion is the primary path from Clarity landing objects (GCS) into BigQuery raw tables. Lineage is extracted from the **pipeline JSON export** (plugins, schemas, connections), not by executing the pipeline.

**When Dataplex already has the link** (supported plugins that touch a BigQuery entity, pipeline has been executed, Data Lineage API enabled): import it (adapter zero). Do not re-parse. See [ADR-0004](docs/adr/0004-dataplex-adapter-zero.md) and [ADR-0007](docs/adr/0007-data-fusion.md).

**When the parser is needed**:
- Custom plugins, unresolved macros (`${…}`), or Cloud Storage Argument Setter (runtime parameters from a GCS JSON file).
- Pipelines not executed recently, or last run older than Dataplex’s 30-day lineage retention.
- Historical backfill beyond Dataplex retention (JOBS_BY_PROJECT query text is typically retained ~180 days and is only a fallback hint → exception).
- Column mappings: the JSON schema gives deterministic identity mappings that Dataplex asset-level lineage does not provide.
- Static definition lineage even if the pipeline has never been run.

**Supported (deterministic fragment)**: explicit GCS (or equivalent) source + BigQuery sink with concrete path, dataset, table, and schema fields. Identity column mappings from the schema. High confidence (~0.95), extractor `datafusion`, operation `LOAD`.

**Fail closed → exception**: unresolved macros, Argument Setter, custom/unknown plugins, missing sink, or non-concrete URNs. Logs are never primary evidence.

The `parse_pipeline` MCP tool calls this parser. Agents are clients; `publish_edge` rejects anything without a tool result id.

See `packages/engine/src/datafusion.ts` (skeleton) and the tests for the exact contract against the existing `Fragment` shape.

## Agent harness

An agent harness that orchestrates dataset certification lives under [`services/harness/`](services/harness/). It loads the `bigquery-dataset-certification` skill, runs a graph of nodes (including a GcpAuthGuard and Dataplex adapter-zero import), calls the existing MCP tools, and emits a structured certification report. Agents remain clients; the publish gate is never bypassed.

See `docs/harness/README.md` and the runnable example `services/harness/examples/certify-table.ts`.

## Quick start

You need Node.js 22 or newer. No GCP project and no credentials.

```bash
git clone https://github.com/YPCC/lineage-foundry.git
cd lineage-foundry
npm install
npm test
npm run dev
```

Open the workbench at [http://127.0.0.1:5173](http://127.0.0.1:5173). The gateway is at [http://127.0.0.1:8787](http://127.0.0.1:8787). The workbench proxies `/api` and `/mcp` to it.

`npm test` runs the engine checks, the MCP checks, and a check that the workbench does not import the parser. `npm run typecheck` is separate.

What you should see:

- **Assessment.** The feasibility note and the checks. All of them pass on the synthetic estate.
- **Sample estate.** Clarity drops, Fusion loads, a BigQuery load, a Composer SQL mart, a Spark summary, and one quarantined procedure.
- **Graph.** Solid lines are published facts. The dashed line is a hint from dynamic SQL, not a fact.
- **Try SQL.** Text is sent to `POST /api/parse`. Do not paste production SQL. It may contain patient literals.

Try the API without the UI:

```bash
curl -s http://127.0.0.1:8787/api/health
curl -s -X POST http://127.0.0.1:8787/api/parse \
  -H 'content-type: application/json' \
  -d '{"sql":"SELECT pat_enc_csn_id FROM `clinical-prod.clarity_raw.pat_enc`"}'
curl -s -X POST http://127.0.0.1:8787/mcp \
  -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

`npm run build` writes the workbench to `apps/workbench/dist`. `npm start` serves that build and the API from the gateway on port 8787.

## Using this repository with agents (OKF)

This repository includes an **Open Knowledge Format (OKF) knowledge bundle** in `docs/okf/` so that agents can understand the purpose, architecture, deterministic rules, ADRs, and extension points **without reading the entire source tree**.

**Recommended agent workflow:**

1. Load `docs/okf/index.md` and follow the links (start with `overview.md` and `concepts/agent-workflow.md`).
2. When building a new feature or changing a parser rule, read the relevant module concept (e.g. `modules/engine.md`) then the specific source files.
3. Always respect the publish gate and the rule that agents call tools; they do not invent edges (see `AGENTS.md` and ADR-0012).
4. After material changes, regenerate or update the OKF bundle so the next agent sees the current state.

A GitHub Action can be added (see `.github/workflows/okf-updater.yml` sketch) to regenerate the OKF on pull requests.

See also [AGENTS.md](AGENTS.md) for the hard rules.

## Where to read next

| Document | What it answers |
|---|---|
| [docs/okf/](docs/okf/) | **OKF knowledge bundle for agents** — start here for agentic understanding |
| [docs/requirements.md](docs/requirements.md) | Functional and non-functional requirements |
| [docs/adr/README.md](docs/adr/README.md) | Decisions: parsers, Dataplex, Composer, Data Fusion, scripts, procedures, Dataproc, identity |
| [docs/architecture.md](docs/architecture.md) | The path from an artefact to a fact |
| [docs/architecture/README.md](docs/architecture/README.md) | C4 diagrams in Draw.io: context, containers, gateway components, GCP deployment |
| [docs/briefing/README.md](docs/briefing/README.md) | Two leadership films: the problem, then the solution, with the scripts |
| [docs/observability.md](docs/observability.md) | Signals reserved for a later dashboard. No screens yet |
| [docs/harness/README.md](docs/harness/README.md) | Agent harness for certification |
| [AGENTS.md](AGENTS.md) | Rules for people and agents changing this repo |
| [services/parser-sqlglot/](services/parser-sqlglot/) | Python SQLGlot parser for dynamic SQL, temps, GCS params, and schema inference |
| [services/harness/](services/harness/) | Certification harness |

## Repository map

| Path | What a new person uses it for |
|---|---|
| `packages/engine` | The deterministic core and the synthetic estate. Start here to change a parser rule. |
| `services/gateway` | The HTTP API. The only process the UI calls. |
| `agents/mcp-server` | `tools/list` and `tools/call`. |
| `apps/workbench` | The interface. It must not import the engine. |
| `contracts/` | JSON schemas and the OpenAPI file. |
| `services/parser-sqlglot` | Python SQLGlot dynamic / multi-statement lineage parser with schema inference. |
| `services/harness` | Agent harness for dataset certification. |
| `services/parser-sql` and the other `services/*` directories | Named boundaries. Most are not processes yet. The README in each says why. |
| `apps/observability` | Reserved for the dashboard. |
| `fixtures/` | Points at the synthetic estate. Do not commit a Clarity extract. |
| `docs/okf/` | OKF knowledge representation for agents. |

## Vocabulary

| Term | Meaning |
|---|---|
| Fragment | One extractor result: inputs, outputs, columns, evidence. |
| Exception | A parser failure. Hints inside it are not edges. |
| Fact | A fragment the publish gate accepted. |
| URN | The identity of a table or object. See [ADR-0005](docs/adr/0005-source-to-target-identity.md). |
| Adapter zero | Dataplex. Import what it already has. Do not redraw it. |

## Common tasks

**Change the SQL rules.** Edit `packages/engine/src/sql.ts`, keep `npm test` green, and remember the production parser will be SQLGlot behind the same response. The subset is a stand-in. [ADR-0003](docs/adr/0003-parser-choice.md).

**Add or extend the Data Fusion parser.** Edit `packages/engine/src/datafusion.ts` (or the adapter that calls it). Supported GCS → BigQuery with explicit schema produces a fragment; macros, Argument Setter, and custom plugins produce exceptions. Keep tests green. See [ADR-0007](docs/adr/0007-data-fusion.md).

**Add a source system.** Add an adapter that returns fragments or exceptions. Do not write the graph yourself. The gateway runs the gate. Register the choice in `docs/adr/` if it is a new system, not a bugfix.

**Ask a lineage question from an agent.** Call `POST /mcp`. Use `parse_sql`, `parse_pipeline`, or `query_lineage`. `publish_edge` rejects a claim that has no tool result.

**Certify a table with the harness.** See `services/harness/examples/certify-table.ts` and `docs/harness/README.md`.

## What is deliberately not here

A fully live Dataplex Data Lineage API client (the harness has the adapter-zero interface), Collibra writes, a model call, certified keys, and the observability dashboard. Those are specified. They are not fully implemented. The Python SQLGlot service is present under `services/parser-sqlglot/`. The agent harness is present under `services/harness/`.
