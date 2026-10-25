---
type: "Documentation"
title: "ADR Summary"
description: "Key Architecture Decision Records that all changes must respect."
resource: "https://github.com/YPCC/lineage-foundry/tree/main/docs/adr"
tags: [adr, decisions, constraints]
timestamp: "2026-10-25T20:00:00Z"
okf_version: "0.1"
---

# ADR Summary

All decisions are Accepted. Newest number wins on conflict. Supersede by adding a new record; do not rewrite history.

| ADR | Title | Key Constraint |
|---|---|---|
| 0002 | Deterministic first, model last | Parsers first; model only on exception path, output proposed |
| 0003 | Parsers for BigQuery SQL | SQLGlot (Python) / ZetaSQL (Java) behind same response shape |
| 0004 | Dataplex is adapter zero | Import existing; do not redraw |
| 0005 | Source to target identity | Canonical URNs (`bigquery://`, `gcs://`, `external://`) |
| 0009 | Procedures and dynamic SQL | Static statements only; EXECUTE IMMEDIATE quarantined |
| 0011 | Service boundaries | Packages become services when needed; same contract |
| 0012 | Agents are clients | Call tools; do not invent edges |
| 0013 | No patient data | Synthetic fixtures; model sees only routine text + column names |
| 0014 | HL7 to FHIR StructureMap | Read StructureDefinitions + StructureMap rules; do not run mapping engine |

Full records in `docs/adr/`. Requirements these serve are in `docs/requirements.md`.
