# Wrapwise

A static web app: people enter their gifts and paper, and it plans straight
cuts and shows each fold in 3D. No backend; everything runs in the browser.
Live at https://axolmain.github.io/wrapwise/.

## Commands

```bash
npm install
npm run dev      # landing page at /, planner at /plan/
npm test         # vitest
npm run build    # tsc, then vite build into dist/
```

Run `npx tsc -p .` and `npm test` before calling a change done. Check visual
changes in the browser: the 3D views are easy to get wrong without looking.

## Map

- `index.html` + `src/landing/`: the landing page. `HeroDemo.tsx` (loaded
  lazily) drives the 3D player on a loop for a box the visitor types in.
- `plan/index.html` + `src/main.tsx` → `src/App.tsx`: the planner, in four
  stages: Gifts (`Editors.tsx`), Paper, Cut plan (`CutPlan.tsx`,
  `Diagram.tsx`), Wrap (`WrapGuide.tsx`).
- `src/brand.ts`: the app's name, tagline and description. `vite.config.ts`
  fills `%BRAND_NAME%` and friends in both HTML pages from it. Never hard-code
  the name.
- `src/sizing.ts`: paper needed for one gift (box, cylinder, ball as gathered
  or candy, bottle), rounding to ruler marks, and growing a piece to absorb a
  thin strip.
- `src/planner.ts`: fits pieces onto the paper with guillotine cuts. Exact
  search up to `EXACT_LIMIT` (7) gifts, plus the `src/pack.ts` heuristic
  beyond that; keeps the better. Strips under `minTrim` stay on a piece.
- `src/lessons.ts`: the written steps. Each shape's list must have exactly
  one entry per animation step in its rig (the first is always the cut);
  a test checks this.
- `src/wrap3d.ts`: three.js rigs (one per shape) and `WrapPlayer`. The caller
  owns the clock: `show(k, ms)` puts step k at that moment. Steps carry a
  camera `view`; `stepTime(k)` gives the fold-line lead and durations.
- `src/coverage.ts` + `src/coverage.test.ts`: checks that the folded paper
  covers each gift and isn't stretched, headless (three-mesh-bvh). It builds
  rigs with `bareRig()` from `wrap3d.ts`, which copies the sizing constants
  in `WrapPlayer.load`: change both together. Known flaws are `it.fails`
  tests.
- `src/visual/`: the gift previews on the Gifts stage, and `PlayerViewer`.
- `src/storage.ts`: the saved session in localStorage (`gift-wrap-planner:v2`)
  and migration from the first version's `v1` data. Don't break either key:
  people have plans saved.
- `src/model.ts`: types, presets, unit formatting, `defaultUnit()` (inches
  in the US, Liberia and Myanmar, else cm) and `paperFor(unit)`.

## Conventions

- Every length is stored in centimetres. Convert only for display, with
  `format`, `measure` and `dimensions` from `model.ts`.
- Pieces: `around` goes around the gift and ends in the seam (3D x), `along`
  runs the other way (3D z).
- Copy is plain, second person, sentence case, and says what to do.
- Pictures in `src/assets/` were made for this project and are free to
  publish.
- `vite.config.ts` uses `base: './'` so the site works from a subfolder on
  GitHub Pages. Link between pages with relative paths (`plan/`, `../`).

## Deploying

`.github/workflows/deploy.yml` tests and builds every push and pull request,
and deploys `dist/` to GitHub Pages on pushes to `main`.

Keep `PROGRESS.md` up to date when finishing a piece of work.
