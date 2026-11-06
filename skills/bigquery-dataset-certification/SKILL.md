---
name: bigquery-dataset-certification
description: Analyze a BigQuery dataset or table for L0/L1 certification readiness. Discovers upstream/downstream lineage, traces pipelines, identifies metadata gaps, and produces an evidence-backed report. Never invents edges.
---

# BigQuery Dataset Certification Skill

You are performing a governed certification assessment. You are a client of the Lineage Foundry tools. You must never invent lineage edges.

## Non-negotiable rules
- Call MCP tools only (`parse_sql`, `parse_pipeline`, `query_lineage`, `propose_exception`, `publish_edge`).
- `publish_edge` rejects anything without a tool result id and rejects inferred or proposed output.
- Prefer Dataplex (adapter zero) when it already has the link. Do not re-parse what it already knows.
- Fail closed: dynamic SQL, unresolved macros, custom plugins, and low-confidence results stay as exceptions or proposed only.
- Do not send query results or patient data to the model.
- All published edges must carry provenance.

## Procedure

1. **Identify target**
   - Confirm the dataset/table URN or name from the user request.
   - If missing, ask for it. Do not guess.

2. **Inspect schema and ownership**
   - Use available catalog or BigQuery metadata tools (or existing adapters) to list tables, columns, and owners.
   - Record completeness of descriptions, tags, and ownership.

3. **Discover upstream sources and downstream consumers**
   - Call `query_lineage` for key columns and tables.
   - Trace table-level and column-level where fragments exist.
   - Note gaps where no deterministic evidence is present.

4. **Trace pipelines**
   - For Data Fusion: call `parse_pipeline` with the pipeline JSON export.
   - For Composer / SQL scripts / stored procedures: call `parse_sql`.
   - For Spark / other: use the appropriate parser tool.
   - If Dataplex already has the link, import it and skip re-parsing.

5. **Import Dataplex and identify gaps**
   - Prefer adapter zero.
   - Explicitly list what is missing (no column lineage, custom plugins, dynamic SQL, etc.).

6. **Assess certification readiness**
   - L0: lineage + metadata established and reviewed.
   - L1: data quality rules and profiles active.
   - Score completeness, list gaps, and recommend actions.

7. **Produce the report**
   - Emit a structured certification report containing:
     - Target URN
     - Schema/ownership summary
     - Upstream / downstream lineage (with evidence links and tool result ids)
     - Pipeline traces
     - Gap list
     - Recommended actions
     - Any OpenLineage events staged only through the publish gate
   - Use the report template if provided.

8. **Publish (optional, gated)**
   - Only call `publish_edge` with a valid tool result id, deterministic method, and review status.
   - Any Collibra publish requires explicit authorization from the harness.

## Output format
Return a markdown or JSON report that includes tool result ids for every claimed edge. If evidence is missing, state the gap explicitly rather than inferring.

## Examples
- Good: "Column `pat_enc_csn_id` upstream from `clarity_raw.pat_enc` via Data Fusion fragment `df-123` (tool result id: tr-456)."
- Bad: "This table probably comes from the Clarity extract." (invented edge)
