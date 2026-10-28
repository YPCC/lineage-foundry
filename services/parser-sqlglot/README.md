# Python SQLGlot Dynamic Lineage Parser

Companion Python implementation for extracting multi-hop table and column lineage from BigQuery dynamic SQL and stored procedures.

See the files in this directory:

- `dynamic_lineage_parser.py` — main parser (temp tables, parameters from GCS, schema inference from BigQuery metadata, runtime query lists)
- `check_bq_lineage_prereqs.py` — verifies required APIs and IAM roles before use

This fills the gap noted in the root README ("the Python SQLGlot service"). It is deterministic-first and can be called by agents or the gateway as an adapter.

Required roles (minimal):
- Schema inference: `roles/bigquery.metadataViewer`
- Runtime job capture: `roles/bigquery.jobUser`
- GCS params: `roles/storage.objectViewer`

Run the check script first:
```bash
python check_bq_lineage_prereqs.py --project YOUR_PROJECT --dataset YOUR_DATASET
```
