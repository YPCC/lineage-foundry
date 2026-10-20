# ADR-0001: Keep decisions in this directory

- Status: Accepted
- Date: 2026-10-19

## Context

Parser and service choices will be revisited as SQLGlot, Dataplex, and Collibra change. A separate ADR repository would drift from the code that implements the decision.

## Decision

Architecture decisions live in `docs/adr/`, numbered, immutable once accepted. A later decision supersedes an earlier one by saying so. The index is [README.md](README.md).

## Consequences

A new person reads the index before changing a parser or an adapter. Pull requests that change a choice add or supersede a record in the same change.

## Alternatives considered

A second GitHub repository only for ADRs. Rejected. The decision and the code that follows it would be reviewed apart.
