# ADR-0013: No patient data, keys stay proposed

- Status: Accepted
- Date: 2026-10-19

## Context

The estate is clinical. Lineage artefacts are SQL, pipeline JSON, and manifests. They can still contain patient literals in a `WHERE` clause or a sample notebook. Key discovery wants row profiles, which are a short step from a dataset.

## Decision

- Fixtures are synthetic. No Clarity extract is committed.
- The workbench tells the user not to paste production SQL that contains patient literals. The gateway does not try to detect PHI. The operator does not send it.
- A future model call receives routine text and catalog column names. It does not receive query results.
- Parsers do not execute SQL, Spark, or Python.
- Primary and foreign keys are proposals. Evidence may be the Clarity dictionary name, a parsed join, or a profile that states counts and null rates only. `certified` stays false. A proposal is not a lineage edge and does not enter OpenLineage.

## Consequences

Key precision will be lower than a profiler that reads rows. Certification is a steward action in a later release, and it is still not lineage.

Logs of the sample must not grow a debug mode that prints source SQL from production without a review of what that SQL contains.

## Alternatives considered

Profile candidate keys with `SELECT COUNT(DISTINCT …)` against production. Rejected for this repository. A future quality service may run statistical scans under its own approval. Those scans still return counts, not rows, and still do not certify keys.
