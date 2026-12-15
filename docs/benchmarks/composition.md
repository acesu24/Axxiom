# Private plot layout and camera repair

13 December 2026 · Windows Electron · Scripted MCP coach · Reduced motion

## What the learner sees

The test deliberately starts with two plots in the same location. During a new question the learner keeps the previous view while AXIOM checks possible revisions privately. Only a successful `coach_present` changes the public scene.

![Seeded overlap](compose-before.png)

With a 20 kN load at the centre of a 10 m simply supported beam, the revised view separates shear from bending moment. The caption uses the model's peak moment of 50 kN·m at 5 m.

![Repaired view at 1500 by 900](compose-after-1500.png)
![Repaired view at 800 by 720](compose-after-800.png)

## Coach contract

End the proposal with `inspect` targeting the plots. Include this option in `coach_preview` when their positions are flexible.

```json
{
  "recovery": {
    "compose": {
      "plots": ["shear", "moment"],
      "caption": "Read shear and moment {{layout}} the beam. Peak moment is {{beamPeak}} at {{beamPeakX}}."
    }
  }
}
```

The renderer supplies world bounds. AXIOM checks projected overlap and framing. If the draft needs repair it can stack plots below the fixed objects or place them beside those objects. It tries the closer camera first. An empty plot list permits camera repair alone. Existing fit and orbit options remain separate. The total budget is five attempts including the original.

Each revision goes through command verification and a fresh render. Check `attempts`, the final view and any `composition.edits` and `composition.text` before presenting a ready ID. A replacement caption is optional and applies only to a successful composition repair. It can use named model quantities and, for plot layouts, the layout direction. The coach supplies the prose.

## Evidence and limits

Run `npm run build` then `node tests/learner-desktop.mjs --compose`. At both sizes the replay checks overlap detection, a clean revised report, unchanged model and stationary objects, one published revision and refusal to reuse its ID. A separate two-column case rejects moving a solid and brings an offscreen column back into view using only the camera. Run `node tests/learner-desktop.mjs --preview` for existing inspection retries.

Only up to four distinct, inspected, ungrouped plots can move. Position bindings, attached notes and dimension references prevent relocation. Projected boxes can overestimate overlap. This checks a final frame and does not guarantee legibility across an animation or every slider setting. Verify the teaching intent and caption separately. Live AGY was skipped.
