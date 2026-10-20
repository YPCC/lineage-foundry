# C4 diagrams

Editable Draw.io files, plus a Mermaid copy of the same picture. Open a `.drawio` file in [diagrams.net](https://app.diagrams.net) or the Draw.io desktop app.

| Level | Audience | Draw.io | Notes |
|---|---|---|---|
| 1 Context | Everyone | [c4-context.drawio](c4-context.drawio) | [c4-context.md](c4-context.md) |
| 2 Containers | Technical | [c4-containers.drawio](c4-containers.drawio) | [c4-containers.md](c4-containers.md) |
| 3 Components | Developers | [c4-components-gateway.drawio](c4-components-gateway.drawio) | Inside the gateway only. [c4-components-gateway.md](c4-components-gateway.md) |
| Deployment | Operations | [c4-deployment-gcp.drawio](c4-deployment-gcp.drawio) | Production target. GCP is the only host of this solution. [c4-deployment.md](c4-deployment.md) |

Decisions behind the pictures are in [../adr/README.md](../adr/README.md). The short narrative is [../architecture.md](../architecture.md). Requirements are in [../requirements.md](../requirements.md).

## Legend

| Mark | Meaning |
|---|---|
| Blue | Lineage Foundry, the system we are building |
| Grey | A neighboring or external system. Shown as a black box |
| Green | A store: a landing bucket or the fact bucket |
| Purple | An identity boundary |
| Pink | Fail closed. Not a published edge |
| Orange, dashed | Accepted in an ADR and not deployed yet |
| Yellow | The single change topic, not a general message bus |

Epic Clarity and Collibra are outside Google Cloud. Everything this solution runs is on GCP.
