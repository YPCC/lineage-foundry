# orchestrator

Not a separate process yet. `routeChange` in the engine maps a change event to adapters and parsers. The model flag is off.

This becomes a service when the queue is Pub/Sub. It still does not mint edges. A BigQuery job, a GCS finalize, a DAG update, a Data Fusion export, a Dataproc completion, or a StructureMap change selects an adapter. Unknown events select nothing.
