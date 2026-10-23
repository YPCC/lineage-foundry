# ADR-0014: HL7 to FHIR through StructureMap

- Status: Accepted
- Date: 2026-10-22

## Context

One clinical path does not start in Clarity. Epic Chronicles, and the Epic bridges ENF and INF, emit HL7. An interface transforms that HL7 into FHIR. FHIR is written to a FHIR store, and a later export lands relational tables in BigQuery. The hospital wants lineage, and later metadata and quality, on that path. The FHIR project already implements the two resources that describe the HL7 to FHIR step: `StructureDefinition` and `StructureMap`.

Running a mapping engine and logging each message would be instance lineage, and it would see patient data. This repository does not do that ([ADR-0013](0013-no-patient-data.md)).

## Decision

The HL7 to FHIR step is an adapter, `hl7-fhir`, in `packages/engine/src/fhir-map.ts`. A change of type `fhir.structuremap.updated` selects it. The model flag stays off.

`StructureDefinition` resources are the nodes. A logical model is the HL7 message. A resource definition is the FHIR type. `StructureMap` rules are the edges.

| Resource | Role | What is read |
|---|---|---|
| `StructureDefinition` | Node | `url`, `kind`, `type`, and the element ids |
| `StructureMap.structure` | Dataset edge | `mode` source and `mode` target, by URL |
| `StructureMap.group.rule` | Field edge | `source.element`, `target.element`, `target.transform` |

Identity extends [ADR-0005](0005-source-to-target-identity.md):

| Thing | URN |
|---|---|
| HL7 v2 message | `hl7://v2/{message}` such as `hl7://v2/ADT_A08` |
| HL7 field | the message URN, plus the field as the column, such as `PID-5.1` |
| FHIR resource | `fhir://r4/{Type}` such as `fhir://r4/Patient` |
| FHIR element | the resource URN, plus the element path as the column, such as `name.family` |
| The map | `fhir-map://{StructureMap.url}` as the artefact, not a node |
| A later FHIR store | `fhirstore://{project}/{store}/{Type}` |
| BigQuery after that | `bigquery://{project}.{dataset}.{table}` as already defined |

A rule is published only when all of these hold:

1. Both structure URLs resolve to a supplied StructureDefinition. A map with no definitions publishes nothing.
2. The source definition is `kind: logical` and the target is `kind: resource`.
3. `source.element` and `target.element` are literal paths. A relative element under a parent rule is prefixed with the parent path (`PID-5` plus `2` becomes `PID-5.2`).
4. Both paths are element ids on those definitions.
5. `transform` is `copy` (identity) or one of `truncate`, `append`, `cast`, `escape`, `dateOp`, `translate`, `cc`, `pointer`, `qty` (expression).

`evaluate`, a path that contains FHIRPath, and any transform this list does not name are exceptions. The hints may repeat the paths. The hints are not edges. The mapping engine is not executed, so a rule cannot be discovered by feeding it a message.

The rest of this pipeline is named so the next adapter does not invent a second identity. It is not parsed here:

| Hop | Evidence that would count | Status |
|---|---|---|
| Chronicles to HL7 | An interface specification export that names the Chronicles item and the HL7 field | No adapter. A message sample is not that export. |
| ENF or INF to HL7 | The bridge configuration, with the same shape | No adapter. Not inferred from Chronicles. |
| FHIR resource to FHIR store | A load manifest that names the store and the resource type | URN reserved. Copy of the resource, not new column lineage. |
| FHIR store to BigQuery | A Dataflow or load job, or a Dataplex link | Use the existing load and Dataplex rules. Do not read it out of the StructureMap. |

Metadata enrichment and data quality, when they are built, attach to these URNs. They do not open a second graph. A quality check may later say a required FHIR element has no rule. That check is not a lineage edge.

## Consequences

`services/adapter-hl7-fhir` is a boundary, like the other adapters. It moves out of the gateway only when it needs its own service account ([ADR-0011](0011-service-boundaries.md)).

Column lineage from this adapter is design-time. It says which field the map sends where. It does not say which message instance produced which FHIR resource.

## Alternatives considered

Execute the HL7 Java mapping engine and scrape its trace. Rejected. That is runtime lineage, it needs a message, and a log line is weaker evidence than the map that was deployed.

Treat the StructureMap as prose and ask a model to list the fields. Rejected. The map is already a machine-readable rule list ([ADR-0002](0002-deterministic-first.md)).
