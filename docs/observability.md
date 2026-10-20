# Observability

No dashboard is built here. The screen design is still to come. `apps/observability` is the place it will land.

When it does, it reads the same facts and exceptions the gateway already returns. It does not keep a second lineage graph. The signals to expose, so the later UI has something to bind to:

- parse success and quarantine age, by parser version
- facts published, proposals waiting, and forged writes `publish_edge` rejected
- gate pass and fail
- freshness of a fact against the evidence window
- whether an agent unlocked the model slot, and that the slot did not publish

Quality scans, once they are live, are a service under `services/quality`. Their results are checks with the same shape as the fixture checks, not a separate product.
