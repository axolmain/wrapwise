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
- Saved plans in localStorage, with migration from the first version.
- Name and description from one config file (`src/brand.ts`).
- Landing page with a live 3D demo for a box the visitor types in, a sample
  cut plan and the four wrapping methods.
- Default unit from the browser's region: inches in the US, Liberia and
  Myanmar, centimetres elsewhere.
- GitHub Pages deployment from `main`.

## Known issues

- On the cut plan, a piece too small for a label shows no number.
- The candy-wrap piece is listed as width × length on the cut plan but
  length × width in the wrap guide.
- The JavaScript bundle is about 1 MB (mostly three.js). The landing page
  loads the 3D demo separately, but the planner loads it up front.
- On a narrow phone, the first (cutting) step of the demo can run slightly
  past the left edge.

## Ideas

- Diagonal (Japanese-style) wrapping for boxes on square sheets.
- Triangular prisms and other shapes.
- Load the 3D guide lazily in the planner as well.
