# BigQuery Dataset Inventory & Lineage Report

Configurable script that, given any project + dataset, produces a searchable report of:

- Project / dataset contents (tables, views, routines)
- Creation time for each object
- Upstream jobs (processes that write into the table)
- Downstream jobs (processes that read from the table)
- Optional graph export (Graphviz DOT + GraphML)

## Speed

- Metadata comes from `INFORMATION_SCHEMA` (milliseconds).
- Job history is filtered by `creation_time` and a configurable lookback window.
- Only jobs that touch the target dataset are returned.

## Requirements

```bash
pip install google-cloud-bigquery pandas networkx pydot
# networkx + pydot are only needed for the optional graph export
```

Authenticate with Application Default Credentials:

```bash
gcloud auth application-default login
```

## Usage

```bash
python scripts/dataset_inventory_lineage.py \
  --project my-gcp-project \
  --dataset clarity_raw \
  --region us \
  --lookback-days 30 \
  --output report.json \
  --csv objects.csv \
  --graph lineage.dot \
  --graphml lineage.graphml
```

## Output

- `report.json` – full searchable report (objects + upstream/downstream job lists + routines)
- `objects.csv` – flat table for Excel / search
- `lineage.dot` – Graphviz source (`dot -Tpng lineage.dot -o lineage.png`)
- `lineage.graphml` – NetworkX-compatible graph

## Notes

- “Last refreshed” is approximated by the most recent upstream job that wrote to the table (within the lookback window). Exact last-modified for every object requires additional `TABLE_STORAGE` or job analysis.
- Jobs older than the lookback window are not included. Increase `--lookback-days` if you need more history (subject to BigQuery job retention, typically 180 days).
- Cross-project reads/writes are captured when they appear in `referenced_tables` or `destination_table`.
- This is inventory + job-derived lineage, not full column-level or Data Fusion pipeline parsing. It is the fast first pass for the Lineage Foundry inventory.

## Pure SQL equivalent (metadata only)

```sql
-- Tables / views
SELECT table_catalog, table_schema, table_name, table_type, creation_time, ddl
FROM `PROJECT.DATASET.INFORMATION_SCHEMA.TABLES`;

-- Routines
SELECT routine_name, routine_type, creation_time, last_altered, ddl
FROM `PROJECT.DATASET.INFORMATION_SCHEMA.ROUTINES`;
```
