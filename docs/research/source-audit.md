# Repository audit

GitHub repository metadata was checked on 11 December 2026. Last push is a maintenance signal. The license column records the repository metadata. Consult the license files and any model-weight terms before redistribution.

The lockfile pins the selected runtime and test versions. The installed MCP TypeScript v1 package reports MIT. It uses the stable v1 SDK imports and an in-memory transport. The chosen desktop stack keeps the classroom local and avoids a separately installed Python worker. AGY is the only intended remote inference path and remains subject to the startup capability check.

## Development

| Repository | Reported license | Last push | AXIOM decision |
| --- | --- | --- | --- |
| [openai/codex](https://github.com/openai/codex) | Apache-2.0 | 2026-12-10 | Reference for development orchestration and repository settings. |
| [openai/skills](https://github.com/openai/skills) | Review upstream terms | 2026-10-28 | Former catalog; inspected format, no external skills adopted. |
| [agentskills/agentskills](https://github.com/agentskills/agentskills) | Apache-2.0 | 2026-11-04 | Use the SKILL.md format and progressive disclosure. |

## Provider and tool protocol

| Repository | Reported license | Last push | AXIOM decision |
| --- | --- | --- | --- |
| [google-antigravity/antigravity-sdk-python](https://github.com/google-antigravity/antigravity-sdk-python) | Apache-2.0 | 2026-11-19 | Official provider candidate; auth differs from CLI subscription. |
| [modelcontextprotocol/typescript-sdk](https://github.com/modelcontextprotocol/typescript-sdk) | Review upstream terms | 2026-12-08 | Adopt pinned v1 package for local validated tool calls. |
| [modelcontextprotocol/python-sdk](https://github.com/modelcontextprotocol/python-sdk) | MIT | 2026-12-01 | Reference for a future Python worker bridge. |

## Teaching

| Repository | Reported license | Last push | AXIOM decision |
| --- | --- | --- | --- |
| [HKUDS/DeepTutor](https://github.com/HKUDS/DeepTutor) | Apache-2.0 | 2026-12-10 | Use learning memory and retrieval as design references. |
| [THU-MAIC/OpenMAIC](https://github.com/THU-MAIC/OpenMAIC) | MIT | 2026-12-10 | Use teaching sequencing and interactive classroom orchestration as design references. |
| [ManimCommunity/manim](https://github.com/ManimCommunity/manim) | MIT | 2026-12-07 | Review object transforms and equation choreography; retain browser rendering. |
| [CAHLR/OATutor](https://github.com/CAHLR/OATutor) | MIT | 2026-12-10 | Reference for adaptive steps and student assessment. |

## Renderer

| Repository | Reported license | Last push | AXIOM decision |
| --- | --- | --- | --- |
| [mrdoob/three.js](https://github.com/mrdoob/three.js) | MIT | 2026-12-10 | Adopt native renderer API, buffer geometry and shader materials. |
| [pmndrs/react-three-fiber](https://github.com/pmndrs/react-three-fiber) | MIT | 2026-12-08 | Defer React binding; native Three.js is enough for this shell. |
| [pmndrs/drei](https://github.com/pmndrs/drei) | MIT | 2026-12-08 | Defer React rendering helpers with React Three Fiber. |
| [greensock/GSAP](https://github.com/greensock/GSAP) | Review upstream terms | 2026-11-04 | Defer animation dependency; local camera interpolation is sufficient. |
| [protectwise/troika](https://github.com/protectwise/troika) | MIT | 2026-11-28 | Candidate for 3D text if DOM-projected labels become insufficient. |
| [unconed/mathbox](https://github.com/unconed/mathbox) | MIT | 2023-05-05 | Reference for math plotting; review maintenance before adoption. |
| [dimforge/rapier.js](https://github.com/dimforge/rapier.js) | Apache-2.0 | 2026-07-12 | Archived reference; rigid body physics is outside the area moment slice. |
| [elalish/manifold](https://github.com/elalish/manifold) | Apache-2.0 | 2026-12-09 | Candidate for constructive solid geometry when composite shapes require it. |
| [gkjohnson/three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) | MIT | 2026-12-09 | Candidate when dense-geometry picking warrants an index. |

## Engineering

| Repository | Reported license | Last push | AXIOM decision |
| --- | --- | --- | --- |
| [ICGH/PyNite](https://github.com/ICGH/PyNite) | MIT | 2020-08-21 | Frame solver candidate; trace the current maintained upstream first. |
| [OpenSees/OpenSees](https://github.com/OpenSees/OpenSees) | Review upstream terms | 2026-12-10 | Advanced structural and earthquake simulation candidate; review license terms before use. |
| [robbievanleeuwen/section-properties](https://github.com/robbievanleeuwen/section-properties) | MIT | 2026-04-16 | Candidate to verify composite and non-rectangular section properties. |
| [sympy/sympy](https://github.com/sympy/sympy) | Review upstream terms | 2026-12-10 | Candidate for symbolic derivations, using a separate worker if needed. |
| [numpy/numpy](https://github.com/numpy/numpy) | Review upstream terms | 2026-12-10 | Numerical arrays for future workers; avoid a Python runtime for one closed form solver. |
| [scipy/scipy](https://github.com/scipy/scipy) | BSD-3-Clause | 2026-12-10 | Numerical methods for later models with validated references. |
| [hgrecco/pint](https://github.com/hgrecco/pint) | Review upstream terms | 2026-11-15 | Candidate for domain solver units boundary. |
| [shapely/shapely](https://github.com/shapely/shapely) | BSD-3-Clause | 2026-12-06 | Candidate for robust planar geometry operations in a future worker. |
| [USEPA/WNTR](https://github.com/USEPA/WNTR) | Review upstream terms | 2026-12-09 | Water network modeling candidate for a hydraulics module. |
| [OpenWaterAnalytics/EPANET](https://github.com/OpenWaterAnalytics/EPANET) | MIT | 2026-12-09 | Reference or worker for future water network simulations. |

## Speech

| Repository | Reported license | Last push | AXIOM decision |
| --- | --- | --- | --- |
| [SYSTRAN/faster-whisper](https://github.com/SYSTRAN/faster-whisper) | MIT | 2026-11-25 | Candidate for local transcription. Benchmark CPU/GPU latency and check weights. |
| [ggml-org/whisper.cpp](https://github.com/ggml-org/whisper.cpp) | MIT | 2026-12-10 | Alternate local transcription. Compare packaged size and latency. |
| [hexgrad/kokoro](https://github.com/hexgrad/kokoro) | Apache-2.0 | 2025-08-06 | Candidate for local synthesis. Verify weights and voice licenses. |
| [OHF-Voice/piper1-gpl](https://github.com/OHF-Voice/piper1-gpl) | GPL-3.0 | 2026-12-10 | Alternate synthesizer; review GPL and model redistribution before packaging. |
| [snakers4/silero-vad](https://github.com/snakers4/silero-vad) | MIT | 2026-11-26 | Candidate to detect turn starts and support voice interruption. |

## App and testing

| Repository | Reported license | Last push | AXIOM decision |
| --- | --- | --- | --- |
| [electron/electron](https://github.com/electron/electron) | MIT | 2026-12-10 | Adopt Windows shell, renderer sandbox and typed preload calls. |
| [vitejs/vite](https://github.com/vitejs/vite) | MIT | 2026-12-10 | Adopt frontend build for the desktop shell. |
| [colinhacks/zod](https://github.com/colinhacks/zod) | MIT | 2026-12-02 | Adopt validation and JSON Schema generation at runtime boundaries. |
| [pmndrs/zustand](https://github.com/pmndrs/zustand) | MIT | 2026-12-07 | Defer; the authoritative state is in the main process. |
| [KaTeX/KaTeX](https://github.com/KaTeX/KaTeX) | MIT | 2026-12-10 | Candidate when equation input grows beyond the fixed HTML formula. |
| [pydantic/pydantic](https://github.com/pydantic/pydantic) | MIT | 2026-12-10 | Candidate for a Python worker validation boundary. |
| [microsoft/playwright](https://github.com/microsoft/playwright) | Apache-2.0 | 2026-12-10 | Adopt Electron interaction tests, screenshot evidence, and renderer checks. |
| [vitest-dev/vitest](https://github.com/vitest-dev/vitest) | MIT | 2026-12-10 | Defer; native Node tests cover the current solver and harness. |
