---
name: integration-testing
description: Test AXIOM's renderer-to-runtime flow, validated scene commits, persistence, cancellation, and provider behavior.
---

Start with `npm run check`, `npm test`, and `npm run build`. Exercise the normal application bridge with a temporary session profile. Cover a complete question and response, malformed scene rejection, interruption with stale events, and restart from committed state.

Use the explicit mock to make assertions repeatable. For live AGY evidence, record version, authentication success, streamed events, observed tool result or supported equivalent, usage, cancellation, and session continuity. Follow the [test instructions](../../../tests/AGENTS.md).
