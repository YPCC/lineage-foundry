# ADR-0010: Dataproc and Spark

- Status: Accepted
- Date: 2026-10-19

## Context

Dataproc jobs in this estate are Spark. They read BigQuery or GCS and write BigQuery, sometimes in another project. The submission is Python or a notebook. Executing it would run unreviewed code. Dataproc can emit OpenLineage from the Spark agent when we own the runtime. Older jobs and ad hoc notebooks did not.

## Decision

1. Prefer the OpenLineage Spark event, or the Dataplex link imported from it ([ADR-0004](0004-dataplex-adapter-zero.md)).
2. If that event does not exist, read the submitted source statically. `read` and `write` targets that are string literals become input and output URNs. A column mapping is recorded only when the source names the columns literally, as the sample `select` of `hsp_account_id` and `tot_chgs` does.
3. `exec`, `eval`, a notebook with no saved source, and a path built at runtime are exceptions. The static scan does not follow them.
4. The job is never executed, locally or on Dataproc, for the purpose of lineage.

Cross-project writes remain one fragment with a policy flag. The URN keeps the real project.

The change router treats `dataproc.job.completed` as a signal to look for the OpenLineage event first and the source second.

## Consequences

Retrospective Spark lineage is table-level except where the source is obvious. Column lineage for Spark is an OpenLineage concern, not a regex concern. `services/parser-spark` is where the static scan moves when it should be a Python process. It still does not write facts. The gateway gates them.

## Alternatives considered

Run the job in a sandbox cluster and read Spark's listener. Rejected for retrospective code. Acceptable only as the OpenLineage agent on the production runtime, where the job was going to run anyway.

Decompile the notebook from the Dataproc log. Rejected as a primary method. Log snippets may be attached to an exception as hints.
