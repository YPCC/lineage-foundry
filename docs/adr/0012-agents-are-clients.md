# ADR-0012: Agents are clients of the tools

- Status: Accepted
- Date: 2026-10-19

## Context

Later work will add agents that answer lineage questions and react to change. It is easy to wrap a model as an MCP server and let it answer from weights. That breaks [ADR-0002](0002-deterministic-first.md).

## Decision

The MCP server exposes the deterministic tools: `parse_sql`, `parse_spark`, `parse_pipeline`, `query_lineage`, `propose_exception`, `publish_edge`. An agent is a client of that server.

- A question about a known script calls `parse_sql` or `query_lineage`. The model tool is not available.
- `propose_exception` requires an exception id. This deployment does not call a model even then.
- `publish_edge` requires a tool result id and a deterministic method. Anything else is rejected.
- An agent exposed as its own MCP server may only forward these tools. It may not add a free-text lineage tool.

The change router is the other client. It selects adapters. Its model flag stays off.

## Consequences

Agent quality is limited by parser coverage. That is visible, because the exception is the answer. A later model call is a new ADR, and it still cannot pass `publish_edge` without a person.

## Alternatives considered

Let the agent write fragments directly. Rejected. The gate would be advisory, and advisory gates get skipped.
