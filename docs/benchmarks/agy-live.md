# Live AGY force triangle test

13 December 2026 · Windows · AGY 1.5.29 · gemini-4-neon-low · AXIOM 69cc0ab

## Scope

The built-in adapter stopped at tool preflight before transmitting a question. In a separate temporary workspace, two signed-in CLI requests used synthetic questions and a short command specification. No student history or account credentials were included in the prompts. The CLI warned that disabling slash commands makes the plan flag ineffective. Both streams reported user input and agent response steps only. This observation cannot establish tool isolation.

## What happened

1. The first prompt requested three coloured arrows, labels and a front view for 3 kN east and 4 kN up. AGY returned a correct 5 kN resultant. Studio withheld the first preview because of partial occlusion at shared endpoints.
2. The operator supplied the first draft, diagnostic, overlay syntax and a follow-up question to a fresh CLI request. AGY returned an inspection declaring the three arrow overlays and incremental edits reversing the vertical force.
3. The operator substituted AGY's corrected inspection and replayed both responses via coach_preview and coach_present in one fresh learner session. Both previews returned ready. The app displayed revisions 1 and 2 at 1200 × 800 with reduced motion. The second reused all six IDs. No renderer errors were observed.

![Upward force](live1.png)

![Reversed vertical force](live2.png)

The resultant magnitude stays at 5 kN. Its angle changes from +53.1° to −53.1° relative to east. The first horizontal label sits over the vertical arrow and the leaders end in empty space. Future tests should use anchored labels and check their association visually.

## Limits

The live requests reported 24,413 and 25,445 total tokens. The CLI reported 98% of the Gemini five-hour allowance remaining after the test. The operator supplied context and handled presentation. Native session resume, cancellation, autonomous tool use and unrestricted question coverage remain unverified. No runtime permissions were changed.
