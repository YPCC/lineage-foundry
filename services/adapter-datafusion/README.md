# adapter-datafusion

Not a separate process yet. The sample extractor runs inside `packages/engine` and is served by the gateway.

Move it here when it needs its own service account. It returns fragments or exceptions. It does not write lineage facts. The gateway runs the publish gate.
