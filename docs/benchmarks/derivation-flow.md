# Continuous derivations and globe motion · Build 15

## While waiting

The desktop globe folds a subset of its particles into two rotating inner layers. Their radii pulse against each other. When formation begins, the swarm starts at the projected positions of the same particles. The pulse reflects a pending request and does not estimate time remaining. During follow-ups the globe shrinks into the header, keeping the previous model in view.

![Globe while the local coach prepares a lesson](waiting-globe.png)

![Pending follow-up with the current drawing retained](waiting-followup.png)

## During a derivation

Use the left and right arrow keys or the two side controls to revisit or advance a step. The learner still controls the pace. A shared symbolic quantity moves to its new location in the next formula. An amber highlight follows the focused objects. The progress line extends as the derivation advances. The Values control switches between symbols and numeric substitution.

![Area swept through height to make volume](derivation-volume.png)

If the step includes a saved cue, the renderer samples the transition from the last drawn view for 650–1100 ms. A new selection can reverse the move mid-flight. Compatible geometry and camera poses interpolate. New or incompatible parts can appear at the endpoint. A step without a cue does not invent physical movement. Reduced motion goes directly to the endpoint.

![Pipe outlet with detail and equations in an 800-pixel window](derivation-compact.png)

## Desktop verification

Windows Electron tests used a local coach with scripted inputs. They exercise the rendering path independently of AGY response time or the quality of a generated lesson.

TypeScript checks, the production build and all 159 automated tests passed. The desktop checks included reduced motion, camera orbit, spatial dragging, the WebGL fallback and interruption.

- Run `node tests/learner-desktop.mjs --flow` to check intermediate projected positions, rapid reversal, reduced motion and saved scene identity.
- Use `--equations` and `--detail` to check the math, resizing, labels and close-up comparison at 1500 and 800 pixels.
- The default learner replay covers startup, particle handoff, follow-up questions, cancellation and restart.
