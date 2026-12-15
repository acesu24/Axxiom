# AXIOM Vision

AXIOM is a local-first Windows spatial visualization harness for learning civil engineering and preparing for the Philippine Civil Engineers Licensure Examination (CELE). Its initial domain covers:

- **MSTE** — Mathematics, Surveying, and Transportation Engineering
- **HGE** — Hydraulics and Geotechnical Engineering
- **PSAD** — Principles of Structural Analysis and Design

## North Star

**AXIOM is the visual extension of an AI coach's imagination.**

An expert professor can understand a concept completely and still struggle to communicate it through words alone. AXIOM gives an AI coach a live, editable 3D spatial canvas where explanations materialize on demand, adapt to follow-ups without losing scene continuity, and remain grounded in independently verifiable engineering calculations.

The student should never need to know a command language, specify rendering primitives, or guess which diagram would help. The student asks naturally, explores live parameters, requests closer angles or cutaways, and says "I still don't understand" until the visual makes the relationship click.

## Architectural Direction

- **Provider-independent visual harness:** The scene graph, geometry engine, deterministic solvers, private preview renderer, and visual verification loop belong to AXIOM. Any compatible AI provider (AGY CLI or future models) operates the harness through strict, validated contracts.
- **Composable, never hardcoded:** Every capability must generalize across topics. Failed questions improve general harness capabilities rather than adding topic-specific lookups.
- **Honest verification:** Visual clarity and numerical correctness are checked independently. Unverified assumptions and failed benchmarks remain explicitly recorded.

See also: [PHILOSOPHY.md](PHILOSOPHY.md) · [HARNESS.md](HARNESS.md) · [ARCHITECTURE.md](ARCHITECTURE.md) · [ROADMAP.md](ROADMAP.md)
