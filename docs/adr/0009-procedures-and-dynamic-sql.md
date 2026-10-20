# ADR-0009: Stored procedures and dynamic SQL

- Status: Accepted
- Date: 2026-10-19

## Context

Stored procedures in this estate build SQL as strings and run it with `EXECUTE IMMEDIATE`. The destination table is often inside that string. SQLGlot represents the procedure as a Command and emits no edges. Treating that as a successful empty parse hides the job.

Some procedures also contain static `INSERT` or `CREATE` statements beside the dynamic block.

## Decision

Scan the routine before parsing.

- `EXECUTE IMMEDIATE`, `CONCAT` used to build a statement, and any string that is executed as SQL are dynamic. The routine is quarantined. Table-shaped tokens found in the text may be stored as hints. Hints are not inputs or outputs and cannot pass `publish_edge`.
- Static statements in the same routine are parsed under [ADR-0008](0008-bigquery-scripts.md) only when they are not themselves built by concatenation. If the static and dynamic parts cannot be separated safely, the whole routine is quarantined.
- A Command result from SQLGlot is the same outcome as a quarantine, not a success with zero columns.
- The model slot may later be asked to structure the hints. It receives the routine text and the catalog. It does not receive row values. Its output is `proposed` and fails the publish gate until a person accepts it.

The sample procedure `rebuild_slice` is the fixture for this rule.

## Consequences

Dynamic procedures will show as gaps until someone rewrites them to static SQL or a steward approves a proposal. That is preferable to a fact we cannot defend.

ZetaSQL may be used to split the routine into statements so the static ones can be saved. It is not used to execute the dynamic string.

## Alternatives considered

Evaluate the dynamic string with the declared parameters and then parse the result. Rejected. Parameter values can be data, and execution is out of bounds ([ADR-0013](0013-no-patient-data.md)).

Publish the hinted tables at low confidence. Rejected. The gate would have to grow an exception for the one case we trust least.
