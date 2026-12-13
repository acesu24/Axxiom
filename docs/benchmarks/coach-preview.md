# Private coach preview · 12 December 2026

The local MCP coach can now test a visual answer privately before changing the learner's scene. The existing direct coach_respond path remains available, including for text-only responses.

## Workflow

1. Read the pending question with coach_read. Use scene_inspect for the authored scene and scene_observe for the last drawn view.
2. Send coach_preview the full response, including turnId, baseRevision, commands and text. Finish with inspect and identify the teaching targets. Specify pins for critical anchors. Only allow an orbit if the question permits a change in viewing direction.
3. Read verification and the final frame report. If a check fails, correct the complete proposal against the same base. Avoid resending the same failing commands. A replacement starts from the committed scene.
4. For a ready proposal call coach_present with its previewId. The app commits the exact stored response through the same turn, revision and engineering checks. The identifier is single-use. Confirm the actual result through scene_observe after playback settles.

| Status | Coach action |
| --- | --- |
| invalid | Correct the commands, constraints or missing inspection. |
| review | Read warnings, remaining issues and pin states. Fix the layout or clarify which view is needed. |
| unavailable | The private renderer timed out, failed or returned incomplete evidence. A visual review has not succeeded. |
| expired | Refresh the question and scene. |
| ready | Present the stored answer or replace it with a new preview. |

The app holds one draft in memory. It sends the proposed scene to an inert, invisible learner-sized canvas with the learner's label styles. The final camera, samples, framing, pins and optional raster counts return through validated IPC. There is no screenshot transmission. The canvas is removed and the private WebGL context released after the report. The pending question, saved scene, undo history and live observation stay unchanged during preview. Cancellation, a new question, replacement, resize or reload expires the old draft. The readback deadline is ten seconds. A new presentation attempt requires another preview if the identifier was consumed.

## Desktop exercise

In the Windows Electron learner a scripted MCP coach placed a bearing behind a panel. The first view returned review with a blocked bearing and zero clear samples. The test then allowed orbit. AXIOM found a side view, returned ready and published it once. The observed camera matched the preview at both 1500 × 900 and 900 × 900. A resize invalidated the earlier ready draft. Repeated presentation was rejected.

![Published bearing view](preview-1500.png)

After building, run `node tests/learner-desktop.mjs --preview`. The test starts from idle with an isolated profile and reduced motion. It checks the original scene and pending turn before publication, and checks the rendered camera, caption and inspection after publication. The [unit tests](../../tests/learner-coach.test.ts) exercise stale and malformed reports, replacement, cancellation and a missing renderer.

This is a provider-independent workflow. The scripted coach chose the retry. Live AGY planning and autonomous tool selection remain untested. Preview checks the final frame and declared constraints. Intermediate frames receive [numerical sampling](verification.md) where applicable. The tool cannot judge the correctness of the explanation, inspect every animation frame or guarantee a student's understanding.
