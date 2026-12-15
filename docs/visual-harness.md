# AXIOM visual coaching contract

The learner should be able to say “I still don't see why” and get a different view of the same idea. Success means the next picture answers the learner's question. A valid command list is only one step toward that goal.

## What the learner should experience

1. **Ask naturally.** Begin with the concept. If measurements are missing, construct a clearly identified illustrative example. Ask one short question only when different interpretations would change what should be taught.
2. **Show the cause.** Choose a view that makes the relationship visible. Use motion, a cross-section, an overlay or an adjustable input when it helps. Keep text short and attach it to what it explains. Preserve the globe, floating captions and one-line question box.
3. **Change one thing.** Give the learner a way to test a prediction. A changed input should update affected shapes, values, annotations and comparisons together. Explain which parts are schematic.
4. **Keep the thread.** On a follow-up preserve object identities, scale, camera direction and settled assumptions unless the learner changes them. Use the actual adjusted scene. If the first view fails to teach, choose a new explanation of the relationship.
5. **Stay honest.** Distinguish an illustrative shape from a computed prediction. Verify dimensions, units, domains and declared checks. A legible image can still be wrong.

## Responsibilities

| Role | Responsibility |
| --- | --- |
| AGY | Infer intent, choose an explanation, propose editable geometry and decide what to revise. |
| AXIOM runtime | Supply scene context, expand compact drawing commands, enforce the schema, evaluate quantities, sample control limits, preview privately and commit only the current turn. |
| Renderer | Project the same geometry used by the model, preserve pins, position labels in free space and report what can be seen. |
| Learner | Direct the next view, manipulate inputs, interrupt or change the question without knowing a command language. |

Use composable operations across subjects. Prompts, IDs and example numbers from the benchmark belong in tests and evidence only. A failed question is a reason to improve a general capability. It must never become an answer lookup.

## Local edits

For an existing slider, “Set width to 2.5 m” can run without another model call. The name or label must match exactly ignoring case, and units must match when supplied. AXIOM checks the input range, step, model and preview. Ambiguous requests or edits that ask for a new explanation go to the coach.

## How to judge a build

Start from an empty session and record the exact unaided question, time to a visible result, provider attempts, any rejected drafts and their causes. Check the mathematics independently. At two window sizes inspect the rendered output for overlap, clipping and ambiguous leaders. Exercise the controls at the beginning, middle and end of their ranges. Ask for a changed assumption and a closer view. Verify what stays fixed. Include unseen questions from MSTE, HGE and PSAD and preserve failures in the report.

## Boundaries of this build

AGY receives structured geometry and visibility observations. It does not see a screenshot or directly judge student understanding. Control sampling verifies that each sampled state is valid independently. It cannot guarantee all combinations, loaded model accuracy or that every relevant dependency was authored. A connecting surface may be an illustration. The live loop has a three-call ceiling and uses the signed-in CLI allowance. Reports should separate fresh generation from replay, visual correctness from numerical correctness, and measured times from performance goals.
