# 0001 Local desktop and bounded tutor operations

Use Electron, Vite, TypeScript and native Three.js for the vertical slice. The first engineering solver is small enough to run as a pure TypeScript function. A local worker can be added when there is an independently validated domain solver to host.

The tutor proposes structured scene state. A process boundary separates the provider from Electron. All scene changes flow through validation and deterministic computation. Browser rendering consumes the resulting view model through a context-isolated preload.
