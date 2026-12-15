# Learner palettes

Choose a swatch in Settings or type `/theme` with the palette ID. The original options are cyan, emerald, obsidian, aurora and blueprint.

| New palette | Command | Primary and accent |
| --- | --- | --- |
| Rose Quartz | `/theme rose` | Rose and pale gold |
| Ember Forge | `/theme ember` | Copper and ice blue |
| Lunar Pearl | `/theme pearl` | Silver and lavender |
| Lichen | `/theme lime` | Chartreuse and clay |
| Twilight | `/theme twilight` | Periwinkle and apricot |

Columns follow the table order. Rows show Axiom, Alaya and the same steel beam under a point load.

![Ten particle views and five beam views](theme-gallery.png)

The learner maps the palette onto the sky, floor, floating panels, particle models, transitions, beam materials, cut faces, vectors and annotations. Theme switching preserves authored scene data and geometry. Numerical field gradients keep their legend colors. Water and the axis gizmo retain familiar reference colors.

After building, run `node tests/theme-desktop.mjs` to exercise the Live renderer in a temporary profile. It preloads a deterministic beam scene and sends no coaching prompt. The Windows run captured all ten palettes at 1080 × 700, both models in each new palette at 800 × 650 and verified the saved selection on reload. Screenshots are under `test-results/themes`.
