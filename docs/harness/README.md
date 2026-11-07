# Agent Harness for Lineage Foundry

This directory documents the harness that orchestrates deterministic lineage extraction and dataset certification.

## Principles
- Agents are clients (ADR-0012). They call MCP tools; they do not invent edges.
- The publish gate remains the source of lineage facts.
- The harness is a client of the existing gateway/MCP surface.
- Skills, plugins, harness, and Semantic Context Compiler are independently versioned.
- Dataplex is adapter zero — import what it already has; fill only the gaps.
- Least-privilege GCP credentials only. The harness never loads or stores service-account keys.

## How to use the harness (example with a specific table)

### 1. Offline / quick check (no gateway, no GCP)
```bash
LINEAGE_USE_ENGINE_DISPATCH=1 npx tsx services/harness/examples/certify-table.ts clinical-prod.clarity_raw.pat_enc
```

### 2. Live run (gateway + GCP ADC)
```bash
# Terminal 1 — start the gateway
npm run dev

# Terminal 2 — certify a table (ADC must be configured)
npx tsx services/harness/examples/certify-table.ts clinical-prod.clarity_raw.pat_enc
```

The example script:
- Takes the table name as the first argument
- Builds the goal: “Analyze <table> for L1 certification, discover upstream/downstream lineage, identify metadata gaps”
- Runs the full graph (GcpAuthGuard → identify target → schema → lineage → pipelines → Dataplex → readiness → report → gated publish)
- Prints the step log and the structured certification report

You can also call it programmatically:

```ts
import { LineageHarness } from "@lineage-foundry/harness";

const harness = new LineageHarness();
const run = await harness.start(
  "Analyze clinical-prod.clarity_raw.pat_enc for L1 certification"
);
const report = await harness.getReport(run.runId);
```

## Layout
- `skills/bigquery-dataset-certification/SKILL.md` — procedural knowledge
- `skills/bigquery-dataset-certification/templates/report.md` — rich report template
- `contracts/harness/certification-report.schema.json` — report contract
- `services/context-compiler/` — model-independent context assembly
- `services/harness/` — runtime control plane + Dataplex import + live MCP client + GcpAuthGuard
- `services/harness/examples/certify-table.ts` — runnable example
- `plugins/lineage-governance/` — packaging

## GCP ADC & service account setup

The harness does **not** manage keys. The gateway / parser processes use Application Default Credentials.

### Required environment (gateway process)
- `GOOGLE_CLOUD_PROJECT` or `GCLOUD_PROJECT`
- One of:
  - `GOOGLE_APPLICATION_CREDENTIALS` pointing at a least-privilege service-account JSON key, or
  - Workload Identity / metadata server (GCE, Cloud Run, GKE), or
  - User ADC from `gcloud auth application-default login` (dev only)

### Least-privilege roles
Grant only:
- `roles/bigquery.metadataViewer` (schema)
- `roles/bigquery.jobUser` (job history)
- `roles/storage.objectViewer` (GCS params / manifests, if used)
- Dataplex lineage reader (adapter zero)

Never grant `roles/bigquery.dataViewer` or broader roles unless explicitly required.

### GcpAuthGuard
The first node in the certification graph (`gcp_auth_guard`) runs `checkGcpAuth()`:
- Verifies project and ADC presence
- Optionally shells out to `services/parser-sqlglot/check_bq_lineage_prereqs.py`
- Records the principal in the run state and report
- Fails the run immediately if checks fail (no GCP tool calls are made)

## Live gateway MCP
The harness uses `GatewayMcpToolDispatch` by default. It sends JSON-RPC `tools/call` to:

```
POST http://127.0.0.1:8787/mcp
```

Override with `LINEAGE_MCP_URL`. For unit tests that must not require a running gateway, set `LINEAGE_USE_ENGINE_DISPATCH=1` (or pass `EngineToolDispatch` explicitly).

## How the harness respects the publish gate
1. Skill instructions explicitly forbid inventing edges.
2. Tool dispatch only calls the existing MCP tools (live or engine).
3. `publish_edge` still requires a tool result id and deterministic method.
4. Policy engine can require explicit approval before any Collibra publish.
5. Exceptions are quarantined; only gate-accepted fragments become OpenLineage events.
6. Dataplex import is preferred (adapter zero); gaps are listed, not filled by invention.
7. GcpAuthGuard runs first and fails closed on missing credentials or roles.

## Adding a new skill
1. Create `skills/<name>/SKILL.md` with frontmatter and a clear procedure.
2. Register it in a plugin if needed.
3. The harness skill loader discovers it by name.
4. Update OKF if the skill changes architectural constraints.

See `skills/bigquery-dataset-certification/SKILL.md` for the reference implementation.
