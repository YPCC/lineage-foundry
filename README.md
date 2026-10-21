# Lineage Foundry

Deterministic lineage for a BigQuery estate that starts in Epic Clarity and lands through GCS, Data Fusion, BigQuery load jobs, Cloud Composer, stored procedures, and Dataproc.

A **lineage fact** is an edge a parser or adapter produced and the publish gate accepted. Agents may call those tools. They do not invent edges. Dataplex is read first, where it already has the link. This repository covers the gaps.

Licensed under [Apache-2.0](LICENSE).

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

## Where to read next

| Document | What it answers |
|---|---|
| [docs/requirements.md](docs/requirements.md) | Functional and non-functional requirements |
| [docs/adr/README.md](docs/adr/README.md) | Decisions: parsers, Dataplex, Composer, Data Fusion, scripts, procedures, Dataproc, identity |
| [docs/architecture.md](docs/architecture.md) | The path from an artefact to a fact |
| [docs/architecture/README.md](docs/architecture/README.md) | C4 diagrams in Draw.io: context, containers, gateway components, GCP deployment |
| [docs/briefing/README.md](docs/briefing/README.md) | Two leadership films: the problem, then the solution, with the scripts |
| [docs/observability.md](docs/observability.md) | Signals reserved for a later dashboard. No screens yet |
| [AGENTS.md](AGENTS.md) | Rules for people and agents changing this repo |

## Repository map

| Path | What a new person uses it for |
|---|---|
| `packages/engine` | The deterministic core and the synthetic estate. Start here to change a parser rule. |
| `services/gateway` | The HTTP API. The only process the UI calls. |
| `agents/mcp-server` | `tools/list` and `tools/call`. |
| `apps/workbench` | The interface. It must not import the engine. |
| `contracts/` | JSON schemas and the OpenAPI file. |
| `services/parser-sql` and the other `services/*` directories | Named boundaries. Most are not processes yet. The README in each says why. |
| `apps/observability` | Reserved for the dashboard. |
| `fixtures/` | Points at the synthetic estate. Do not commit a Clarity extract. |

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

**Add a source system.** Add an adapter that returns fragments or exceptions. Do not write the graph yourself. The gateway runs the gate. Register the choice in `docs/adr/` if it is a new system, not a bugfix.

**Ask a lineage question from an agent.** Call `POST /mcp`. Use `parse_sql` or `query_lineage`. `publish_edge` rejects a claim that has no tool result.

## What is deliberately not here

A live Dataplex client, the Python SQLGlot service, Collibra writes, a model call, certified keys, and the observability dashboard. Those are specified. They are not implemented.
