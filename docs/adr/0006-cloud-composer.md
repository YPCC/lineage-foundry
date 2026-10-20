# ADR-0006: Cloud Composer

- Status: Accepted
- Date: 2026-10-19

## Context

Cloud Composer is managed Apache Airflow. A DAG is a graph of tasks. The lineage people ask about is usually the SQL a task ran, not the Python that scheduled it. Some tasks are `PythonOperator` or notebooks with no SQL file. Composer can also emit OpenLineage when the provider is installed, and Dataplex already ingests part of that.

## Decision

Two evidence paths, in this order:

1. If the Airflow OpenLineage provider emitted an event, or Dataplex already has the Composer link, import it ([ADR-0004](0004-dataplex-adapter-zero.md)).
2. Otherwise parse the DAG. A task that references a SQL file is an edge from the task to that file. The SQL file is then parsed by the SQL parser ([ADR-0003](0003-parser-choice.md)). The DAG parse does not guess columns.

`PythonOperator`, `BashOperator`, and any task with no SQL artefact and no OpenLineage event are exceptions. They are not given a guessed target.

The change router treats `composer.dag.updated` as a signal to re-read the DAG. The event itself is not an edge.

## Consequences

Column lineage for Composer comes from the SQL file or from imported OpenLineage, never from the DAG structure alone. A DAG that builds SQL in Python and never writes it to a file fails closed.

The production parser for the DAG is an Airflow DAG AST, not a regex over the Python file. The sample in this repo only shows the task-to-SQL-file hop.

## Alternatives considered

Execute the DAG's task callables to see what SQL they produce. Rejected. That runs unreviewed code, and it can run against a warehouse.

Treat every task dependency as a table edge. Rejected. Task order is not data flow.
