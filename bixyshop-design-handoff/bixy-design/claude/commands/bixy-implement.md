---
description: Implement one BixyShop screen (all 4 variants) and loop on its design QA until it passes
argument-hint: <screen-id from bixy-design/pages/pages.json, e.g. s2-cart>
---
Implement the BixyShop screen `$ARGUMENTS`.

1. Read `bixy-design/CLAUDE.md`. Find `$ARGUMENTS` in `bixy-design/pages/pages.json` and read its requirement ids in `bixy-design/specs/requirements/` and the matching sections of `bixy-design/specs/business-rules.md`.
2. Look at all four reference images listed for the screen (`pages/reference/<variant>.png`), mobile and desktop, light and dark. Note layout, spacing, hierarchy and every state drawn.
3. Read the design source(s) in `pages/source/` for structure, exact Persian copy and sample data. Map each `Bixy.X` usage to the app's DS component. Do not restyle DS components locally; if a component is missing a variant, add it to the component and its gallery entry.
4. Implement the route with real data loading, plus the `?fixture=design` data taken from the design source. Responsive between the two breakpoints using `bp-tablet` and `bp-desktop`; nothing may overflow at 390px.
5. Run `npm --prefix bixy-design/qa run qa:one -- $ARGUMENTS`. Open `bixy-design/qa/report/summary.md`; for visual failures compare `qa/report/actual/<id>.png` with the reference and `qa/report/diff/<id>.png` (red = differs; `worstBands` gives the rows).
6. Fix and re-run until every variant of `$ARGUMENTS` passes. Do not edit references, thresholds, `config.json` rules or `waivers.json` to make a check pass. If something cannot match for a real reason (data, platform), stop and explain it to the user with the diff image path so the designer can decide.
7. Finish with: what was built, files touched, QA result for the 4 variants.
