# Open-ended questions in AXIOM Live

13 December 2026 · Windows Electron · AGY 1.5.29 · gemini-4-neon-low

Each run started with an empty app profile at 1280 × 720. The test typed the original question without specifying numbers, drawing instructions or an expected answer. The runtime has no branches for these prompts. Both first drafts failed visibility checks. Both second drafts passed. These observations describe one run per question. Earlier failures in the user's session had no detailed trace.

| Question | First private preview | Published on attempt 2 | Elapsed across attempts |
| --- | --- | --- | --- |
| can you show me what happens in weirs | Structure partly obscured the upstream water and tailwater | Side view with flow arrows, a labelled crest and adjustable upstream head | 89 s |
| show me how resultant work | Central pin and adjacent arrows partly obscured the forces | Force parallelogram with equation steps and three controls | 67 s |

## What changed

The coach can choose an illustrative example when a learner leaves quantities open. Following a rejection it gets measured viewport dimensions, camera, object bounds, obstruction samples, label warnings and verification feedback when available. It can edit a private command batch by zero-based index or replace it. The full batch must pass verification and render again. After two unsuccessful visual proposals the coach is asked for a simpler representation. Each turn has at most three provider calls. Cancellation or a newer question prevents stale drafts from committing.

The live session retains up to 18 attempt summaries in memory, including stage, diagnostic, elapsed time and reported token count when supplied. The study view shows retry progress and a short failure detail. The CLI can retain its own history. No complete provider drafts are stored in app diagnostics.

## Rendered evidence

The first live captures showed controls overlapping explanations. After correcting the layout we replayed the generated objects, models, inspections and captions through the local coach. That is why these screenshots say Local coach. Both replays passed private preview and every slider changed the model and a rendered object or label at both window sizes.

![Flow over the crest](question-1-1280.png)
![Vector addition](question-2-1280.png)

[Compact flow view](question-1-800.png) · [Compact force view](question-2-800.png)

The first example adjusts upstream height and computed discharge. The falling sheet is schematic and stays fixed. The second example uses 4 kN and 3 kN separated by 60 degrees, giving √37 kN or about 6.08 kN. The arrows are illustrative and leave a gap around the pin. Some labels remain close to geometry. The checks do not establish that every annotation, engineering assumption or slider extreme is correct.

## Run again

After building, run `node tests/live-questions.mjs` to use real quota. Supply `question-1` or `question-2` to run one. Local captures go to `test-results/questions`. Run `node tests/learner-desktop.mjs --questions` to replay those captures without AGY. The replay expects single-state scenes with inspections and checks any sliders for visible changes. A different valid representation may need different review. Unit tests cover indexed edits, revalidation, measured feedback and the correction limit.
