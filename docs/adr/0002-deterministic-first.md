# ADR-0002: Deterministic first, model last

- Status: Accepted
- Date: 2026-10-19

## Context

The Clarity estate was not written for lineage. Scripts contain dynamic SQL, notebooks, and custom plugins. A model can describe those, and it can also invent an edge that no artefact supports. Clinical lineage that cannot be traced to an artefact is not usable.

## Decision

A lineage fact exists only when a parser or adapter produced a fragment and the publish gate accepted it. The gate, in `packages/engine/src/assembler.ts`, rejects inferred method, confidence below 0.7, missing evidence, a missing input or output, and review status `proposed`.

A model is not on the success path. It may be invoked only after a parser has returned an exception id, and this repository does not invoke one. Model output would be `proposed` and would fail the gate until a person approves it.

## Consequences

Gaps stay visible as exceptions. Coverage will be lower than a system that guesses. That is the point. Every published edge has an extractor name and an artefact URI.

## Alternatives considered

Model-first extraction, with a parser used only to check the model. Rejected. The fluent answer would become the fact, and the gate would have nothing independent to check.
