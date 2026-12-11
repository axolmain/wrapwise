# Gift wrap planner

Enter your gifts and the size of your wrapping paper. The planner shows where
to cut the paper, in which order, and how to fold each piece. It uses as little
of the roll as it can.

```bash
npm install
npm run dev     # http://localhost:5173
npm test
npm run build   # static site in dist/
```

## How it works

**Paper for one gift** (`src/wrap.ts`). For a box with faces `a` (the face it
sits on), `b` (its height in that position) and `c` (its length):

- around: `2(a + b) + overlap`: the perimeter plus enough to tape the seam
- along: `c + b + 2 × extra`: each end needs `b/2` so the top and bottom flaps
  meet when folded over the end, plus a little extra

All six ways of laying the box down are tried. A tube needs `πd + overlap` by
`length + d + 2 × extra` (the ends pleat in to the centre). A ball needs a square
of side `πd`, so the middle of each edge reaches the top, where it is gathered.

**Fitting the pieces onto the paper** (`src/pack.ts`). Pieces are placed with
"guillotine" cuts: every cut goes straight across the piece of paper you are
holding, which is how scissors work. The planner tries many orders, rotations
and split choices and keeps the layout that fits the most gifts in the
shortest length of paper, so the leftover stays one usable piece.

**The 3D folding animation** (`src/wrap3d.ts`, three.js, loaded only when
needed). The paper is a set of flat panels joined by hinges, so each fold is
a rotation about an edge. Box ends fold sides-in, top-down, bottom-up, with the
corners tucking under along 45° creases. A tube is a ring of narrow strips
whose ends pleat in one triangle at a time. A ball's sheet bends onto the
sphere and gathers into a tied tuft. Every gift starts with scissors cutting
the piece out of a larger sheet along that piece's red lines in the cut plan.
A dashed fold line shows briefly before each fold happens. Animation step N
matches written step N in `src/steps.ts`, and the current step is written
under the 3D view with Back, Replay and Next buttons.

Sources for the rules of thumb:
[NRICH, wrapping presents](https://nrich.maths.org/163),
[The Week on wrapping with less paper](https://theweek.com/articles/441721/how-wrap-present-mathematical-precision-waste-less-paper),
[How to wrap a cylinder](https://www.howtowrapapresent.com/how-to-wrap-a-cylinder),
[The diagonal wrapping fallacy](https://instructables.com/The-Diagonal-Wrapping-Fallacy).

## Ideas not built yet

- Diagonal (Japanese-style) wrapping, which can fit a box on a square sheet
  that is too narrow for the usual method
- Triangular prisms and other shapes
- Printable cut sheet

## License

MIT
