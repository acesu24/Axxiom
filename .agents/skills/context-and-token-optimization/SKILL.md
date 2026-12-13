---
name: context-and-token-optimization
description: Reduce AXIOM prompt, tool, and session context overhead while preserving live tutor state and usage evidence.
---

Send the current question, concise recent turns, relevant learner evidence, scene summary, and the selected operation schema. Keep renderer data, full development instructions, and unrelated prior lessons out of the prompt. Maintain stable semantic identifiers when summarizing scenes.

Compare usage using the same provider and input scenario. Preserve absent usage as unknown. Recheck that a resumed learner can reference the prior scene and that current-turn instructions are still represented. See the [architecture](../../../ARCHITECTURE.md).
