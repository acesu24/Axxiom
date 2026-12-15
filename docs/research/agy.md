# AGY integration findings

[Direct AGY coaching](../benchmarks/agy-direct.md) · Run `npm.cmd run start:live` or double-click **AXIOM Live.cmd**. The signed-in CLI generated and revised a force diagram through the app. Escape and scene restoration passed. All 112 automated tests passed. This opt-in mode uses real quota.

## 13 December 2026 · AGY 1.5.29

The built-in AgyRuntime still rejected the advertised tools before sending a student prompt. Separately, two authenticated CLI print requests to gemini-4-neon-low succeeded with synthetic data. A test operator relayed the replies through the existing learner MCP endpoint. The [two-turn test](../benchmarks/agy-live.md) documents the manual steps and remaining gaps.

## Earlier baseline

AGY 1.5.9 is installed on the Windows development machine. Google documents local use of the unmodified CLI over headless stdin/NDJSON or ACP. The CLI can report text deltas, structured output, conversation IDs and terminal token usage. The app uses headless JSON over a spawned executable with an isolated profile, an app-controlled workspace, session-only settings, a narrow child environment and no renderer process access. [Headless CLI](https://antigravity.google/docs/cli/headless/) · [CLI permissions](https://antigravity.google/docs/permissions/) · [Additional Terms](https://antigravity.google/terms/)

| Test | Observed outcome |
| --- | --- |
| Real CLI with empty custom tool list and isolated profile | Accepted the agent, workspace, schema and request-review settings. Init advertised 55 native tools, including shell and file operations. The probe stopped before sending a student prompt. |
| Real CLI with a loopback fixture and dummy auth | Parsed stdin, emitted streaming deltas, terminal status, conversation ID and usage. A positive list exposed only the configured finish tool and an injected task tool in the fixture's model-facing declarations. |
| Real CLI with plan mode and an empty list against the fixture | The init catalog stayed broad. The fixture observed an injected task tool. |
| ACP review | Client capabilities can omit optional client-side file and terminal methods. AGY documents no client capability that removes its own native tools. |
| SDK auth | Google's Python SDK documents Gemini API keys, Vertex API key or ADC and supported local models. Its documented SDK authentication does not reuse the installed CLI's personal subscription login. |

The CLI adapter withholds stdin when init reports any tools and aborts on a provider tool step if one appears after preflight. The local MCP server belongs to AXIOM and does not run inside the tutor process. It handles validated scene composition and engineering computation. [Custom agents](https://antigravity.google/docs/subagents/) · [Upstream tool reporting](https://github.com/google-antigravity/antigravity-cli/issues/1615) · [Upstream injected tools](https://github.com/google-antigravity/antigravity-cli/issues/1015) · [SDK authentication](https://antigravity.google/docs/sdk/authentication/)

Authenticated inference, live token streaming, provider-side cancellation, live usage and native provider resume are unverified. The app owns its current scene and bounded recent transcript. A dedicated CLI profile would require its own sign-in after a supported tool-isolation route has been verified.
