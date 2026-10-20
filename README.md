# Lineage Foundry

Deterministic lineage facts for a BigQuery estate. A **lineage fact** is an edge the publish gate accepted because a parser or adapter produced it. Agents may call those tools. They do not invent edges.

Licensed under [Apache-2.0](LICENSE).

## Run

```bash
npm install
npm test
npm run dev
```

The gateway listens on [http://127.0.0.1:8787](http://127.0.0.1:8787). The workbench listens on [http://127.0.0.1:5173](http://127.0.0.1:5173) and proxies `/api` and `/mcp` to the gateway. Node 22 or newer.

`npm run build` writes the workbench to `apps/workbench/dist`. `npm start` serves that build and the API from the gateway.

## What is running

| Path | Role |
|---|---|
| `packages/engine` | URNs, BigQuery SQL subset, sample adapters, assembler, gates, synthetic estate |
| `services/gateway` | `GET /api/workbench`, `POST /api/parse`, `POST /mcp` |
| `agents/mcp-server` | `tools/list` and `tools/call`. The model tool does not call a model |
| `apps/workbench` | The interface. It does not import the parser |
| `contracts/` | The schemas those processes share |

The sample estate is synthetic. It contains no patient rows. Do not paste production SQL that contains patient literals into the workbench.

## What is not a process yet

`services/parser-sql` is the next split: Python SQLGlot, then Java ZetaSQL when SQLGlot returns a Command node. The request and response stay `POST /api/parse`. Adapter, quality, and orchestrator directories are the same kind of boundary. They become processes when they need their own language, identity, or scale. Until then the gateway calls the engine in-process.

`apps/observability` is reserved. Signals the gateway must already be able to expose are listed in [docs/observability.md](docs/observability.md). There is no dashboard until that design arrives.

## Rule for agents

Read [AGENTS.md](AGENTS.md). `publish_edge` rejects a claim with no tool result id, and it rejects anything inferred. `propose_exception` stays locked until a parser tool has returned an exception id.
