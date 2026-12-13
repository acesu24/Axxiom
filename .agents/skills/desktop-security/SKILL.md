---
name: desktop-security
description: Review or modify AXIOM Electron security, preload IPC, app storage, and AGY process controls.
---

Trace each renderer capability through preload to the main handler. Validate sender and payload before invoking privileged code. Keep safe defaults for context isolation, node integration, navigation, and permissions. Treat provider replies as untrusted data. Keep credentials in the official AGY authentication path.

Verify an unexpected sender, invalid payload, oversized response or timeout, and cancelled process. Check that the renderer has no Node.js or filesystem interfaces. [Electron security tutorial](https://www.electronjs.org/docs/latest/tutorial/security)
