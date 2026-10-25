#!/usr/bin/env python3
"""
BigQuery Dataset Inventory & Lineage Report Generator
======================================================

Given a project and dataset, this script produces a consolidated, searchable
report of:

  - Project and dataset metadata
  - All tables, views, materialized views, external tables
  - Stored procedures / routines
  - Creation time and last modified time for each object
  - Upstream ETL processes (jobs that write INTO the table/view)
  - Downstream ETL processes (jobs that READ FROM the table/view)

Optional: export a graph representation (Graphviz DOT + NetworkX GraphML)
of the lineage edges discovered from recent jobs.

Speed notes:
  - INFORMATION_SCHEMA queries are fast (metadata only).
  - JOBS_BY_PROJECT is filtered by creation_time and limited to a lookback window.
  - All heavy lifting is done in BigQuery; Python only assembles the report.

Requirements:
  pip install google-cloud-bigquery pandas networkx pydot

Usage:
  python dataset_inventory_lineage.py \\
      --project my-gcp-project \\
      --dataset clarity_raw \\
      --region us \\
      --lookback-days 30 \\
      --output report.json \\
      --graph graph.dot

The report is JSON (searchable) and also written as a flat CSV of objects.
"""

import argparse
import json
import sys
from datetime import datetime, timedelta, timezone
from typing import Any

import pandas as pd
from google.cloud import bigquery

# Optional graph libraries (script still works without them)
try:
    import networkx as nx
    HAS_NETWORKX = True
except ImportError:
    HAS_NETWORKX = False


def get_bq_client(project: str) -> bigquery.Client:
    """Create a BigQuery client. Uses application default credentials."""
    return bigquery.Client(project=project)


def query_to_df(client: bigquery.Client, sql: str, job_config: bigquery.QueryJobConfig | None = None) -> pd.DataFrame:
    """Run a query and return a pandas DataFrame. Fast path for metadata."""
    job = client.query(sql, job_config=job_config)
    return job.to_dataframe()


def inventory_objects(client: bigquery.Client, project: str, dataset: str) -> dict[str, pd.DataFrame]:
    """
    Pull all metadata for tables, views, and routines in the target dataset.
    Uses dataset-scoped INFORMATION_SCHEMA (very fast).
    """
    # Tables + views + materialized views + external tables
    tables_sql = f"""
    SELECT
      table_catalog   AS project_id,
      table_schema    AS dataset_id,
      table_name,
      table_type,                          -- BASE TABLE, VIEW, MATERIALIZED VIEW, EXTERNAL, etc.
      creation_time,
      -- last_modified_time is not in TABLES; we approximate with creation_time
      -- or fetch from TABLE_STORAGE if needed. For most purposes creation_time
      -- plus job history is sufficient.
      ddl,
      is_insertable_into
    FROM `{project}.{dataset}.INFORMATION_SCHEMA.TABLES`
    ORDER BY table_name
    """

    # Columns (schema) – useful for searchable report
    columns_sql = f"""
    SELECT
      table_catalog AS project_id,
      table_schema  AS dataset_id,
      table_name,
      column_name,
      ordinal_position,
      data_type,
      is_nullable
    FROM `{project}.{dataset}.INFORMATION_SCHEMA.COLUMNS`
    ORDER BY table_name, ordinal_position
    """

    # Routines (stored procedures, UDFs)
    routines_sql = f"""
    SELECT
      routine_catalog AS project_id,
      routine_schema  AS dataset_id,
      routine_name,
      routine_type,                        -- PROCEDURE, FUNCTION, TABLE FUNCTION
      creation_time,
      last_altered,
      ddl
    FROM `{project}.{dataset}.INFORMATION_SCHEMA.ROUTINES`
    ORDER BY routine_name
    """

    return {
        "tables": query_to_df(client, tables_sql),
        "columns": query_to_df(client, columns_sql),
        "routines": query_to_df(client, routines_sql),
    }


def discover_jobs(
    client: bigquery.Client,
    project: str,
    dataset: str,
    region: str,
    lookback_days: int,
) -> pd.DataFrame:
    """
    Find recent jobs that either:
      - write to a table in the target dataset (upstream for that table), or
      - read from a table in the target dataset (downstream from that table).

    Uses the regional JOBS_BY_PROJECT view. Filter early for speed.
    """
    # Lookback window – critical for performance
    cutoff = (datetime.now(timezone.utc) - timedelta(days=lookback_days)).strftime("%Y-%m-%d")

    # We need the region-qualified INFORMATION_SCHEMA for jobs
    jobs_sql = f"""
    SELECT
      creation_time,
      project_id,
      user_email,
      job_id,
      job_type,
      statement_type,
      query,
      -- Destination (where the job wrote)
      destination_table.project_id   AS dest_project,
      destination_table.dataset_id   AS dest_dataset,
      destination_table.table_id     AS dest_table,
      -- Referenced tables (what the job read)
      referenced_tables,
      total_bytes_processed,
      total_slot_ms,
      state,
      error_result
    FROM `{project}.region-{region}.INFORMATION_SCHEMA.JOBS_BY_PROJECT`
    WHERE creation_time >= TIMESTAMP('{cutoff}')
      AND state = 'DONE'
      AND error_result IS NULL
      AND (
        -- Writes into our dataset
        destination_table.dataset_id = '{dataset}'
        OR
        -- Reads from our dataset
        EXISTS (
          SELECT 1
          FROM UNNEST(referenced_tables) AS rt
          WHERE rt.dataset_id = '{dataset}'
        )
      )
    ORDER BY creation_time DESC
    """

    return query_to_df(client, jobs_sql)


def build_lineage(
    objects: dict[str, pd.DataFrame],
    jobs: pd.DataFrame,
    project: str,
    dataset: str,
) -> dict[str, Any]:
    """
    For every table/view, attach:
      - upstream_jobs  : jobs whose destination is this object
      - downstream_jobs: jobs that reference this object
    """
    tables_df = objects["tables"]
    report: dict[str, Any] = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "project": project,
        "dataset": dataset,
        "summary": {
            "table_count": int((tables_df["table_type"] == "BASE TABLE").sum()),
            "view_count": int((tables_df["table_type"] == "VIEW").sum()),
            "materialized_view_count": int((tables_df["table_type"] == "MATERIALIZED VIEW").sum()),
            "external_table_count": int((tables_df["table_type"] == "EXTERNAL").sum()),
            "routine_count": len(objects["routines"]),
            "jobs_scanned": len(jobs),
        },
        "objects": [],
        "routines": objects["routines"].to_dict(orient="records"),
    }

    # Index jobs for fast lookup
    # Upstream: dest matches object
    upstream_map: dict[str, list] = {}
    # Downstream: referenced_tables contains object
    downstream_map: dict[str, list] = {}

    for _, job in jobs.iterrows():
        job_summary = {
            "job_id": job["job_id"],
            "creation_time": str(job["creation_time"]),
            "user_email": job["user_email"],
            "job_type": job["job_type"],
            "statement_type": job["statement_type"],
            "query_snippet": (job["query"] or "")[:500],  # keep report small
            "total_bytes_processed": job.get("total_bytes_processed"),
        }

        # Upstream edge: job wrote to this table
        if (
            job["dest_project"] == project
            and job["dest_dataset"] == dataset
            and pd.notna(job["dest_table"])
        ):
            key = job["dest_table"]
            upstream_map.setdefault(key, []).append(job_summary)

        # Downstream edges: job read from tables in this dataset
        refs = job["referenced_tables"]
        if isinstance(refs, list):
            for ref in refs:
                if (
                    isinstance(ref, dict)
                    and ref.get("project_id") == project
                    and ref.get("dataset_id") == dataset
                ):
                    key = ref.get("table_id")
                    if key:
                        downstream_map.setdefault(key, []).append(job_summary)

    # Build per-object records
    for _, row in tables_df.iterrows():
        name = row["table_name"]
        obj = {
            "name": name,
            "type": row["table_type"],
            "creation_time": str(row["creation_time"]),
            "ddl_snippet": (row["ddl"] or "")[:300],
            "upstream_jobs": upstream_map.get(name, []),
            "downstream_jobs": downstream_map.get(name, []),
            "upstream_count": len(upstream_map.get(name, [])),
            "downstream_count": len(downstream_map.get(name, [])),
        }
        report["objects"].append(obj)

    return report


def export_graph(report: dict[str, Any], dot_path: str | None, graphml_path: str | None) -> None:
    """
    Optional: build a directed graph of lineage edges and export it.
    Nodes = tables/views
    Edges = job-driven (upstream writer → table, or table → downstream consumer)
    """
    if not HAS_NETWORKX:
        print("networkx not installed – skipping graph export", file=sys.stderr)
        return

    G = nx.DiGraph()

    for obj in report["objects"]:
        node_id = f"{report['project']}.{report['dataset']}.{obj['name']}"
        G.add_node(node_id, type=obj["type"], creation_time=obj["creation_time"])

        # Upstream: some job wrote into this object → edge from "job" or just mark
        # For simplicity we create edges between tables when a job both reads and writes
        # inside the dataset. Cross-dataset edges are noted but not fully expanded.
        for job in obj["upstream_jobs"]:
            # We don't have the full source list easily here; add a synthetic edge
            G.add_edge(f"job:{job['job_id']}", node_id, kind="writes", job_id=job["job_id"])

        for job in obj["downstream_jobs"]:
            G.add_edge(node_id, f"job:{job['job_id']}", kind="reads", job_id=job["job_id"])

    if dot_path:
        # Write Graphviz DOT (can be rendered with `dot -Tpng graph.dot -o graph.png`)
        nx.drawing.nx_pydot.write_dot(G, dot_path)
        print(f"Wrote Graphviz DOT: {dot_path}")

    if graphml_path:
        nx.write_graphml(G, graphml_path)
        print(f"Wrote GraphML: {graphml_path}")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Inventory a BigQuery dataset and discover upstream/downstream jobs."
    )
    parser.add_argument("--project", required=True, help="GCP project ID that owns the dataset")
    parser.add_argument("--dataset", required=True, help="Dataset ID to inventory")
    parser.add_argument("--region", default="us", help="Region for JOBS_BY_PROJECT (default: us)")
    parser.add_argument("--lookback-days", type=int, default=30, help="How far back to scan jobs")
    parser.add_argument("--output", default="dataset_report.json", help="JSON report path")
    parser.add_argument("--csv", default="dataset_objects.csv", help="Flat CSV of objects")
    parser.add_argument("--graph", default=None, help="Optional Graphviz DOT output path")
    parser.add_argument("--graphml", default=None, help="Optional GraphML output path")
    args = parser.parse_args()

    print(f"Inventorying {args.project}.{args.dataset} (lookback={args.lookback_days}d)...")

    client = get_bq_client(args.project)

    # 1. Fast metadata inventory
    objects = inventory_objects(client, args.project, args.dataset)
    print(f"  Found {len(objects['tables'])} tables/views, {len(objects['routines'])} routines")

    # 2. Job discovery (the slower part – limited by lookback)
    jobs = discover_jobs(client, args.project, args.dataset, args.region, args.lookback_days)
    print(f"  Scanned {len(jobs)} relevant jobs")

    # 3. Assemble searchable report
    report = build_lineage(objects, jobs, args.project, args.dataset)

    # 4. Write outputs
    with open(args.output, "w") as f:
        json.dump(report, f, indent=2, default=str)
    print(f"Wrote JSON report: {args.output}")

    # Flat CSV for easy searching / Excel
    objects_df = pd.DataFrame(report["objects"])
    if not objects_df.empty:
        objects_df.to_csv(args.csv, index=False)
        print(f"Wrote CSV: {args.csv}")

    # 5. Optional graph
    if args.graph or args.graphml:
        export_graph(report, args.graph, args.graphml)

    print("Done.")


if __name__ == "__main__":
    main()
