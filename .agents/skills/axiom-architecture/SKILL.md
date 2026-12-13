---
name: axiom-architecture
description: Evolve AXIOM subsystem contracts, dependency choices, and the implementation roadmap for the local spatial tutor.
---

Read the [architecture](../../../ARCHITECTURE.md) and [roadmap](../../../ROADMAP.md). Trace the normal path from the renderer through Electron, the runtime, deterministic tools, validated scene data, and persisted state. Assign one owner to each contract change.

Choose dependencies that solve a concrete gap. For a significant change, record the decision, alternatives, security and maintenance tradeoffs, and a rollback route in [decisions](../../../docs/decisions/).

Validate a changed boundary through its normal caller and record commands and outcomes in [implementation status](../../../docs/implementation-status.md).
