# AXIOM development instructions

AXIOM is a local-first Windows spatial tutor for civil engineering and CELE preparation. Codex develops the desktop app. AGY powers live tutoring through the runtime boundary.

- Read [ARCHITECTURE.md](ARCHITECTURE.md), [ROADMAP.md](ROADMAP.md), and [implementation status](docs/implementation-status.md) before cross-subsystem changes. Follow the nearest subsystem instructions and load only the skills relevant to the task.
- Keep renderer, desktop privileges, runtime, teaching state, and deterministic engineering separate. Provider output enters through versioned validated data. Runtime capabilities exclude arbitrary shell, filesystem, and renderer code execution.
- Preserve user history on upgrade. Ignore late results from interrupted or superseded turns. Keep mock execution explicit and keep provider failures visible.
- Use deterministic engineering tools for values and label dimensions and assumptions. Timelines and camera transitions illustrate the calculation.
- Run `npm run check`, `npm test`, and `npm run build` for changes to shared behavior. Launch with `npm start` for desktop changes. Visually inspect renderer changes and record environment and results for claims about live behavior.
- Give independent work to a bounded specialist when delegation is authorized. Assign one owner per shared interface and reserve independent QA for fresh verification.
- Record important contract decisions and actual evidence under `docs/`. Update status and known issues before handoff.
- For each new build, verify it, commit the scoped project changes and push to the configured GitHub branch. Confirm the remote commit and report any failure. Keep secrets, unrelated edits and transient test output out of commits.
