# AXIOM aim and philosophy

## The aim

AXIOM gives a civil engineering coach a live 3D workspace they can reshape while a student is learning. Start with civil engineering and engineering mathematics for Philippine Civil Engineers Licensure Examination review. The project succeeds when a coach can make the next useful visual in the moment the student needs it.

A coach can know the answer and explain it accurately, yet the student may still struggle to picture it. AXIOM lets the coach draw the explanation in space, then change that drawing as the student gets more specific. A student can steer with requests such as “Cut the beam here,” “Turn it so I can see the cross-section,” and “Keep that angle and show me how the load acts.” The beam remains the same object as the explanation evolves. The coach preserves the parts the student understands and changes the view around what remains unclear.

## Where the flexibility comes from

- **Build from visual actions.** Create geometry, cut a solid, isolate an object, move the camera, add an annotation, or animate a change. A coach can combine these actions to explain a structural section, a soil profile, or a pipe using the same workspace.
- **Keep the scene as part of the conversation.** Preserve object identity, camera, and annotations across follow-ups. A request like “show me the other side of that piece” can refer to the current model. The next edit should preserve the context that helps the student understand it.
- **Let the student control the pace and view.** Zoom in, hide distractions, repeat a transition, or compare states when those changes help. A teaching sequence earns its value by responding to what the student still needs to see.
- **Give the coach room to improvise.** Reusable geometry, camera, and annotation tools should cover arrangements the developer never built as lessons. Use a new topic to test whether an operation is general enough to reuse.
- **Make engineering claims independently checkable.** A coach can illustrate a relationship with geometry and arrows. When the scene claims a numerical stress, area moment, or displacement, a verified calculation should supply the values and state their units and assumptions. The coach still decides what to emphasize visually.
- **Keep the scene engine independent of who operates it.** A human coach or a test client can use the same tools. An AI tutor can join as an operator once it can safely inspect and edit the scene. AXIOM owns the scene. The operator decides what to explain next.

## What a successful lesson looks like

1. The coach starts with an empty scene and constructs a beam, its supports, and a load arrow from reusable parts.
2. The student asks to look inside at a location the developer never specified. The coach cuts the existing beam, explains the exposed face, and turns the camera toward it.
3. The student asks to remove distracting details and compare two views. The coach retains the original context and arranges the comparison in the same scene.
4. A different topic, such as the bore of a pipe, uses the same operations. Any extra tool earns its place by supporting more than one teaching example.

Early beam and pipe walkthroughs verify authored edits and rendered geometry. A live Codex evaluation also used an unplanned retaining-wall follow-up to change the view and draw an explanation in the existing scene. [Walkthroughs and screenshots](benchmarks/studio.md) · [Live coach evaluation](benchmarks/coach.md)

## Development focus

The current milestone is the authoring instrument itself. Exercise it with human-directed commands and live desktop inspection. Add more expressive geometry, measurements, grouping, and staged motion where they make a new explanation possible. Revisit AGY integration after the studio can reliably support the kinds of follow-ups we want the tutor to handle. [Current build](implementation-status.md) · [Architecture](../ARCHITECTURE.md) · [Roadmap](../ROADMAP.md)
