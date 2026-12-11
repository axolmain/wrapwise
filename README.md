# Wrapwise

[![Test and deploy](https://github.com/axolmain/wrapwise/actions/workflows/deploy.yml/badge.svg)](https://github.com/axolmain/wrapwise/actions/workflows/deploy.yml)

Enter your gifts and the size of your wrapping paper. Wrapwise shows where
to cut the paper, in which order, and how to wrap each piece, one step at a
time. It uses as little of the roll as it can.

**Try it:** https://axolmain.github.io/wrapwise/

The app's name, tagline and description live in `src/brand.ts`. Change them
there and the page titles, description and logo follow.

```bash
npm install
npm run dev     # landing page at /, planner at /plan/
npm test
npm run build   # static site in dist/
```

## How it works

The site has two pages. The landing page (`src/landing/`) has a live demo:
type in a box and watch it get cut out and wrapped. The planner (`plan/`)
has four stages: Gifts, Paper, Cut plan and Wrap. Lengths are kept in
centimetres and shown in the unit you pick. New plans start in inches in the
US, Liberia and Myanmar, and in centimetres everywhere else. Plans saved by the first version
of the app are converted when it loads (`src/storage.ts`).

**Paper for one gift** (`src/sizing.ts`). For a box with faces `a` (the face it
sits on), `b` (its height in that position) and `c` (its length):

- around: `2(a + b) + overlap`: the perimeter plus enough to tape the seam
- along: `c + b + 2 × extra`: each end needs `b/2` so the top and bottom flaps
  meet when folded over the end, plus a little extra

All six ways of laying the box down are tried. A tube needs `πd + overlap` by
`length + d + 2 × extra` (the ends pleat in to the centre). A ball can be wrapped two
ways. Gathered: a square of side `πd`, so the middle of each edge reaches the
top, where it is gathered and tied. Candy: rolled in a tube `πd + overlap`
around and `πd/2` plus a tail at each end long, then tied at both ends like a
sweet. Each tail is a quarter of the width, and at least 4 cm so it can be
tied.
A bottle is rolled like a tube, `πd + overlap` around, with its base pleated
(`d/2 + extra`) and a tuft above the neck to gather and tie (`d + extra`), so
`height + 1.5d + 2 × extra` along. Guides agree on the method but not on the
tuft (anything from "enough to gather" to 8 in for a wine bottle), so the tuft
is a rule of thumb: one bottle width.

Every piece is then rounded up to whole ruler steps (0.5 cm or ⅛ in), with
the extra going into the overlap and end flaps. That way every edge and cut in
the plan lands on a ruler mark and reads the same wherever it is printed.

**Fitting the pieces onto the paper** (`src/planner.ts`). Pieces are placed
with "guillotine" cuts: every cut goes straight across the piece of paper you
are holding, which is how scissors work. Up to 7 gifts, the planner searches
every guillotine layout and keeps the one that fits the most gifts in the
shortest length of roll, or on a sheet the one that leaves the biggest single
offcut. Above 7 gifts that search gets too slow, so it also runs a faster
heuristic (`src/pack.ts`) and keeps whichever is shorter. On random tests the
full search used 4 to 7% less paper than the heuristic alone for 3 to 7 gifts,
and was never worse.

Strips narrower than 3 cm (1¼ in) are not worth cutting off. They stay on the
piece next to them as extra overlap or end flap, as long as the end flaps
still fit.

**The 3D folding animation** (`src/wrap3d.ts`, three.js). The paper is a set of flat panels joined by hinges, so each fold is
a rotation about an edge. Box ends fold sides-in, top-down, bottom-up, with the
corners tucking under along 45° creases. A tube is a ring of narrow strips
whose ends pleat in one triangle at a time. A ball's sheet bends onto the
sphere and gathers into a tied tuft. A bottle's sheet rolls around it, pleats
over the base, then squeezes onto the shoulder and neck when the bottle stands
up. A candy-wrapped ball is rolled like a tube and
pinched and tied at each end. Every gift starts with scissors cutting
the piece out of a larger sheet along that piece's red lines in the cut plan.
A dashed fold line shows briefly before each fold happens. Animation step N
matches written step N in `src/lessons.ts`. The Wrap stage plays the steps
one after another, with a progress bar, a scrubber and speed control.

Sources for the rules of thumb:
[NRICH, wrapping presents](https://nrich.maths.org/163),
[The Week on wrapping with less paper](https://theweek.com/articles/441721/how-wrap-present-mathematical-precision-waste-less-paper),
[How to wrap a cylinder](https://www.howtowrapapresent.com/how-to-wrap-a-cylinder),
[Messina Hof on wrapping a bottle](https://www.messinahof.com/blog/how-to-wrap-a-bottle-of-wine/),
[Paper Mart on wrapping a wine bottle](https://blog.papermart.com/how-to/gift-wrap-wine-bottle/),
[The diagonal wrapping fallacy](https://instructables.com/The-Diagonal-Wrapping-Fallacy).

## Deploying

Every push and pull request is tested and built by
`.github/workflows/deploy.yml`. Pushes to `main` are published to GitHub
Pages. The build uses relative paths (`base: './'`), so it also works from any
subfolder on another static host: upload `dist/`.

## Ideas not built yet

- A "cleanest wrap" mode that compares shaped cuts with the plain rectangle
  for each gift and picks the neatest, weighing paper used, bulk at the
  folds, how hard it is to fold and whether offcuts are still usable: a
  circle for a gathered ball (no corner bulk) or petal gores, end-cap circles
  for tubes, trimmed end-flap corners or a cross-shaped net for boxes, and a
  shaped top tuft for bottles. A circle can stay on the straight-cut plan as
  an extra cut inside its own square; petals and nets cannot.
- More wrapping styles, roughly in order: the diagonal (Japanese
  department-store) wrap, which needs less paper and can fit a box on a
  square sheet too narrow for the usual method; decorative pleats; the
  kimono wrap; a pleated diagonal; a spiral wrap for tubes from long, thin
  offcuts; a colour block or belly band from an offcut; an envelope fold for
  cards; a bow or rosette folded from scraps; and a shirt-and-tie novelty
  wrap. Harder: twist-top or pinwheel wraps for square boxes, and furoshiki
  fabric wraps.
- Triangular prisms and other shapes

## License

MIT
