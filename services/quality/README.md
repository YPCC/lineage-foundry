# quality

Not a separate process yet. The sample checks are fixtures on the estate payload.

A later data-quality service runs scans and returns the same check record: id, dataset, rule, status, signal. It does not certify keys and it does not publish lineage. The observability app reads those checks. It does not own them.
