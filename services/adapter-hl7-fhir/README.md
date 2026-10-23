# adapter-hl7-fhir

Not a separate process yet. The reader is `adaptStructureMap` in `packages/engine/src/fhir-map.ts`.

It reads a FHIR `StructureMap` and the `StructureDefinition` resources that map names. Logical models are the HL7 nodes. Resource definitions are the FHIR nodes. A rule with a literal source element and a literal target element is a field edge. `evaluate`, FHIRPath, and an element the definition does not list are exceptions.

It does not execute a mapping engine, and it does not read an HL7 message. Chronicles to HL7, and ENF or INF to HL7, are not this adapter. Those hops need their own exports. The decision is [ADR-0014](../../docs/adr/0014-hl7-fhir-structuremap.md).

Move this directory into a process when the reader needs its own service account. It returns fragments or exceptions. The gateway runs the publish gate.
