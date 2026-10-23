# ADR-0011: When a package becomes a service

- Status: Accepted
- Date: 2026-10-19

## Context

The target picture is one service per parser and per adapter, plus a quality service, with the workbench calling APIs. Standing all of those up before the contract is stable would freeze the wrong boundaries.

## Decision

`services/gateway` is the only process the workbench and MCP clients call.

| Future process | Becomes a process when | Speaks |
|---|---|---|
| `parser-sql` | SQLGlot replaces the TypeScript subset | `POST /api/parse` response |
| ZetaSQL helper | A fixture returns Command from SQLGlot | The same response, only for that fallback |
| `parser-spark` | The static scan should run in Python | Fragments or exceptions |
| `adapter-gcs`, `adapter-bigquery`, `adapter-composer`, `adapter-datafusion`, `adapter-dataproc`, `adapter-hl7-fhir` | The reader needs its own service account | Fragments or exceptions |
| `quality` | A scan runs against a real table | Check records |
| `orchestrator` | The queue is Pub/Sub | Change event in, adapter names out |
| Dataplex import | We hold a real lineage-API client | Fragments, marked as imported |

The assembler and the publish gate stay inside the gateway. Adapters do not write the graph. The workbench does not gain a new client for each process. It keeps calling the gateway.

## Consequences

Directories under `services/` that only contain a README are intentional. They are not unfinished microservices. Adding a network hop without one of the reasons above requires a new ADR.

## Alternatives considered

One repository per service now. Rejected. The contract would be copied, and the fixture tests would not run together.

A single process forever. Rejected. SQLGlot is Python and ZetaSQL is Java. Those cannot stay inside the TypeScript gateway.
