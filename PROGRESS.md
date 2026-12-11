# Progress

## Done

- Sizing for boxes, tubes, balls (gathered or candy wrap) and bottles, with
  every piece rounded up to ruler marks (0.5 cm or ⅛ in).
- Cut planner: exact guillotine search up to 7 gifts, heuristic fallback
  above that, never longer than the old heuristic. Strips under 3 cm (1¼ in)
  stay on a piece instead of being cut off.
- Planner UI in four stages (Gifts, Paper, Cut plan, Wrap), from the
  prototype's design, with a step-by-step 3D guide for every shape: cut,
  fold lines shown just before each fold, scrubber, speed control, Play all.
- Box ends fold one side at a time (left, then right, then top, then
  bottom), and a tube's first two pleats fold slowly on their own before the
  rest follow, so the hardest steps are easy to follow.
- Coverage and stretch check (`src/coverage.ts`): at the last step the paper
  covers every box, tube, ball and bottle, with no flat paper stretched.
- Saved plans in localStorage, with migration from the first version.
- Name and description from one config file (`src/brand.ts`).
- Landing page with a live 3D demo for a box the visitor types in, a sample
  cut plan and the four wrapping methods.
- Default unit from the browser's region: inches in the US, Liberia and
  Myanmar, centimetres elsewhere.
- GitHub Pages deployment from `main`.

## Known issues

- In the 3D model, gathered paper (ball tops, candy ends, bottle neck and
  tuft) and the candy and bottle seam strip stretch or squash, and a few small
  drawn openings show (ball and candy throats, bottle cap and base centre).
  On very large candy balls and bottles a thin slit opens along the seam
  because the drawn paper thickness doesn't scale. Each is recorded as an
  expected failure in `src/coverage.test.ts`; fixing one turns its test red,
  so switch it to a normal test then.
- Pushes to `main` have not been starting the deploy workflow on GitHub
  (only manual runs work). Until that's solved, run "Test and deploy" from
  the repo's Actions tab after pushing.
- On the cut plan, a piece too small for a label shows no number.
- The candy-wrap piece is listed as width × length on the cut plan but
  length × width in the wrap guide.
- The JavaScript bundle is about 1 MB (mostly three.js). The landing page
  loads the 3D demo separately, but the planner loads it up front.
- On a narrow phone, the first (cutting) step of the demo can run slightly
  past the left edge.

## Ideas

- "Cleanest wrap" mode: for each gift, compare non-rectangular cuts with the
  plain rectangle and pick the neatest result, weighing paper used, bulk at
  the folds, how hard it is to fold, and whether the offcuts are still usable.
  Candidates:
  - Ball: a circle instead of a square for the gathered style (no corner
    bulk; the corners are about 21% of the square), or petal (orange-peel)
    gores, which need no gathering but are fiddly.
  - Tube or short cylinder: a rectangle with tabbed ends plus two end-cap
    circles instead of pleating.
  - Box: trimmed end-flap corners for flatter ends, the diagonal (Japanese)
    wrap, or a cross-shaped net (least paper, exact faces).
  - Bottle: a shaped or fringed top tuft.

  Packing: a circle can stay on the straight-cut plan by placing it in its own
  square and cutting it out as an extra step. Petals and nets would mean
  giving up straight guillotine cuts.
- Triangular prisms and other shapes.
- Load the 3D guide lazily in the planner as well.

More wrapping styles, roughly in the order worth adding:

1. Diagonal (Japanese department-store) wrap: one clean diagonal seam, no
   bulky ends, and less paper. There is a known formula for the smallest
   sheet. Its folds don't line up with the box's edges, so the animation
   needs new rigs.
2. Decorative pleats: accordion pleats across the top before wrapping. Each
   pleat takes twice its depth in extra paper.
3. Kimono wrap: one edge folded back and crossed over in a V. Best with
   double-sided or two-colour paper.
4. Pleated diagonal: a diagonal wrap with pleats along the seam.
5. Spiral wrap for tubes: a strip wound at an angle, which can use up long,
   thin offcuts.
6. Colour block or belly band: a contrasting band around the middle, which
   can come from an offcut.
7. Envelope or pouch fold for flat gifts like cards and gift cards.
8. A bow or rosette folded from offcuts, as a separate "make a bow from your
   scraps" extra.
9. Shirt-and-tie novelty wrap.

Harder, but worth listing: twist-top or pinwheel wraps for square boxes, and
furoshiki fabric wraps (easy to size, about three times the box, but they need
cloth-like animation).
